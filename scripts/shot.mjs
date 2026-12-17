#!/usr/bin/env node
/**
 * dsh-dream-skin-gallery · 真机 E2E 截图/探针（零依赖：Edge headless + CDP over WebSocket）。
 *
 * 用法：
 *   node scripts/shot.mjs <hostPort> <out.png> [--theme <id>] [--w 1440] [--h 900] [--wait 1500]
 *                         [--dark|--light] [--eval "<js>"] [--click "<selector>"]
 * 流程：启动 Edge headless（独立 user-data-dir）→ CDP 注入已签名 cookie → 打开 GUI →
 *       （可选）经 window.__dsb__.setTheme() 走真实写路径（configForms → Host → profile patch）→
 *       等待画布提交 → 截图 → 打印探针 JSON（data-dsb-theme / 覆盖层 / 背景图 / 错误属性）。
 * 模块导出：withPage(port, fn) 供其他脚本复用（fn 收到 {evaluate, screenshot, navigate}）。
 */
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { dshFetch, signCookie } from "./dsh-api.mjs";

const EDGE_CANDIDATES = [
	"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/Applications/Chromium.app/Contents/MacOS/Chromium",
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
	constructor(ws) {
		this.ws = ws;
		this.id = 0;
		this.pending = new Map();
		this.listeners = [];
		ws.addEventListener("message", (ev) => {
			const msg = JSON.parse(ev.data);
			if (msg.id !== undefined) {
				const p = this.pending.get(msg.id);
				if (p) {
					this.pending.delete(msg.id);
					msg.error ? p.reject(new Error(`${msg.error.message} (${msg.error.code})`)) : p.resolve(msg.result);
				}
			} else for (const l of this.listeners) l(msg);
		});
	}
	send(method, params = {}, sessionId) {
		const id = ++this.id;
		const payload = { id, method, params };
		if (sessionId) payload.sessionId = sessionId;
		return new Promise((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			this.ws.send(JSON.stringify(payload));
		});
	}
	waitEvent(method, sessionId, timeout = 30000) {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => { remove(); reject(new Error(`timeout waiting ${method}`)); }, timeout);
			const l = (msg) => {
				if (msg.method === method && (!sessionId || msg.sessionId === sessionId)) {
					clearTimeout(timer); remove(); resolve(msg.params);
				}
			};
			const remove = () => { this.listeners = this.listeners.filter((x) => x !== l); };
			this.listeners.push(l);
		});
	}
}

async function connect(url) {
	const ws = new WebSocket(url);
	await new Promise((resolve, reject) => {
		ws.addEventListener("open", resolve, { once: true });
		ws.addEventListener("error", (e) => reject(new Error(`ws error ${url}`)), { once: true });
	});
	return new Cdp(ws);
}

/** 启动浏览器并打开 GUI 页面；fn 完成后无论成败都关闭浏览器。 */
export async function withPage(hostPort, fn, { width = 1440, height = 900 } = {}) {
	const edge = EDGE_CANDIDATES.find((p) => existsSync(p));
	if (!edge) throw new Error(`no Chromium browser found; tried ${EDGE_CANDIDATES.join(", ")}`);
	const profile = mkdtempSync(join(tmpdir(), "dsb-edge-"));
	const dbgPort = 9400 + Math.floor(Math.random() * 400);
	const child = spawn(edge, [
		"--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
		"--hide-scrollbars", "--mute-audio", `--window-size=${width},${height}`,
		`--remote-debugging-port=${dbgPort}`, `--user-data-dir=${profile}`, "about:blank",
	], { stdio: "ignore" });
	try {
		let version;
		for (let i = 0; i < 60; i++) {
			try { version = await (await fetch(`http://127.0.0.1:${dbgPort}/json/version`)).json(); break; } catch { await sleep(250); }
		}
		if (!version) throw new Error("Edge CDP did not come up");
		const browser = await connect(version.webSocketDebuggerUrl);
		// 先以 about:blank 建会话种认证 cookie，再导航；导航完成后重新 attach 一次——
		// about:blank → http 触发渲染进程交换，旧 flatten 会话的 DOM agent 不重绑
		// （DOM.querySelector 永远看到 about:blank，文件上传等 DOM 域操作会失效）。
		const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
		let sessionId = (await browser.send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
		const enableAll = (sid) => Promise.all([
			browser.send("Page.enable", {}, sid), browser.send("Runtime.enable", {}, sid),
			browser.send("Network.enable", {}, sid), browser.send("DOM.enable", {}, sid),
			browser.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sid),
		]);
		await enableAll(sessionId);
		const { readSessionSecrets } = await import("./dsh-api.mjs");
		const secrets = readSessionSecrets();
		if (secrets.length === 0) throw new Error("no browser-session secret");
		const full = signCookie(hostPort, secrets[0]);
		const eq = full.indexOf("=");
		const set = await browser.send("Network.setCookie", { name: full.slice(0, eq), value: full.slice(eq + 1), domain: "127.0.0.1", path: "/", httpOnly: true }, sessionId);
		if (!set.success) throw new Error(`cookie set failed: ${JSON.stringify(set)}`);

		const evaluate = async (expression, { awaitPromise = true } = {}) => {
			const r = await browser.send("Runtime.evaluate", { expression, awaitPromise, returnByValue: true }, S.id);
			if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
			return r.result.value;
		};
		/** 当前会话 id（导航后重 attach 会变）；所有页面级调用经 S.id 取。 */
		const S = { id: sessionId };
		const navigate = async (path = "/") => {
			const loaded = browser.waitEvent("Page.loadEventFired", S.id, 60000);
			await browser.send("Page.navigate", { url: `http://127.0.0.1:${hostPort}${path}` }, S.id);
			await loaded;
			// 重绑：脱离后重新 attach，DOM/Runtime/Network 域全部落到新文档
			await browser.send("Target.detachFromTarget", { sessionId: S.id });
			S.id = (await browser.send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
			await enableAll(S.id);
		};
		/** 往 <input type=file> 塞文件（真实 change 事件；selector 须唯一命中）。 */
		const upload = async (selector, files) => {
			const { root } = await browser.send("DOM.getDocument", { depth: 0 }, S.id);
			const { nodeId } = await browser.send("DOM.querySelector", { nodeId: root.nodeId, selector }, S.id);
			if (!nodeId) throw new Error(`no element for ${selector}`);
			await browser.send("DOM.setFileInputFiles", { nodeId, files }, S.id);
		};
		const screenshot = async (file) => {
			const r = await browser.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }, S.id);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, Buffer.from(r.data, "base64"));
			return file;
		};
		return await fn({ evaluate, navigate, screenshot, upload, browser, session: S, get sessionId() { return S.id; } });
	} finally {
		child.kill("SIGKILL");
		await sleep(300);
		try { rmSync(profile, { recursive: true, force: true }); } catch { /* best effort */ }
	}
}

/** 画布探针：当前皮肤与关键视觉状态。 */
export const PROBE = `(() => {
	const de = document.documentElement, b = document.body;
	const cs = getComputedStyle(b), hs = getComputedStyle(de);
	const bg = cs.backgroundImage || "";
	return {
		theme: de.getAttribute("data-dsb-theme"),
		on: de.hasAttribute("data-dsb-on"),
		darkShell: b.hasAttribute("data-ds-dark-theme"),
		error: de.getAttribute("data-dsb-error"),
		bodyHasArt: /url\\(/.test(bg),
		bodyBgLayers: bg.split("url(").length - 1,
		bodyBgSize: cs.backgroundSize,
		htmlBgColor: hs.backgroundColor,
		bodyBgColor: cs.backgroundColor,
		rootBgColor: getComputedStyle(document.getElementById("root") || b).backgroundColor,
		scrimK: de.style.getPropertyValue("--dsb-scrim-k"),
		aBase: de.style.getPropertyValue("--dsb-a-base"),
		sidebarFill: hs.getPropertyValue("--dsw-specific-sidebar-fill").trim().slice(0, 80),
		label: hs.getPropertyValue("--dsw-alias-label-primary").trim(),
		dbg: typeof window.__dsb__ === "object" ? { current: window.__dsb__.current, themes: window.__dsb__.themes, imported: window.__dsb__.imported } : null,
		conversation: !!document.querySelector("[data-conversation-scroll]"),
		conversationCount: document.querySelectorAll("[data-conversation-scroll]").length,
		dialogOpen: !!document.querySelector('[role="dialog"]'),
		bodyBgImage: bg.slice(0, 160),
		styleTags: document.querySelectorAll('style[data-plugin="dsh-dream-skin-gallery"]').length,
	};
})()`;

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
	const args = process.argv.slice(2);
	const [hostPort, out] = args;
	const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
	const has = (k) => args.includes(k);
	const theme = opt("--theme", null);
	const wait = Number(opt("--wait", "1500"));
	const port = Number(hostPort);
	await withPage(port, async ({ evaluate, navigate, screenshot, upload }) => {
		await navigate(opt("--path", "/"));
		// 等待 client bundle 注册（最多 20s）
		for (let i = 0; i < 80; i++) {
			if (await evaluate(`typeof window.__dsb__ === "object"`)) break;
			await sleep(250);
		}
		if (has("--dark")) await evaluate(`(() => { try { localStorage.setItem("dsh-theme", "dark"); } catch {} return true; })()`);
		await sleep(wait);
		// 关掉首启「预览版说明」等欢迎弹窗（headless 新 profile 必现；真实用户只看一次）
		for (let i = 0; i < 3; i++) {
			const clicked = await evaluate(`(() => {
				const btn = [...document.querySelectorAll("button")].find((b) => /^(继续|Continue|知道了|Got it|开始使用)$/i.test((b.textContent || "").trim()));
				if (btn) { btn.click(); return true; } return false;
			})()`);
			if (!clicked) break;
			await sleep(500);
		}
		await sleep(600);
		if (theme !== null) {
			const ok = await evaluate(`window.__dsb__ && window.__dsb__.setTheme(${JSON.stringify(theme)})`);
			console.error(`setTheme(${theme}) → ${ok}`);
		}
		// 交互阶段：eval → click → click-text → upload（顺序即参数语义；面板需先由 eval/click 打开）
		if (opt("--eval", null)) console.error("eval →", JSON.stringify(await evaluate(opt("--eval", null))));
		if (opt("--click", null)) await evaluate(`document.querySelector(${JSON.stringify(opt("--click", null))})?.click(), true`);
		if (opt("--click-text", null)) await evaluate(`(() => { const el = [...document.querySelectorAll("button, a, [role=button], [role=tab], div")].find((e) => e.children.length <= 3 && (e.textContent || "").trim() === ${JSON.stringify(opt("--click-text", null))}); if (el) { el.click(); return true; } return false; })()`);
		if (opt("--upload", null)) {
			const arg = opt("--upload", null);
			const eq = arg.lastIndexOf("=");
			await upload(arg.slice(0, eq).trim(), [arg.slice(eq + 1).trim()]);
		}
		if (opt("--post-wait", null)) await sleep(Number(opt("--post-wait", "0")));
		// 等待画布提交到目标主题（最多 15s；导入主题含预解码 + 兴趣中心检测）
		for (let i = 0; i < 60; i++) {
			const p = await evaluate(PROBE);
			if (theme === null) break;
			if (theme === "off" ? !p.on : p.theme === theme) break;
			await sleep(250);
		}
		await sleep(Number(opt("--settle", "600")));
		if (opt("--post-eval", null)) console.error("post-eval →", JSON.stringify(await evaluate(opt("--post-eval", null))));
		await screenshot(out);
		console.log(JSON.stringify(await evaluate(PROBE), null, 2));
		console.error(`screenshot → ${out}`);
	}, { width: Number(opt("--w", "1440")), height: Number(opt("--h", "900")) });
}
