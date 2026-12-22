// dsh-dream-skin-gallery · node half
//
// 职责：
// 1. 声明 volatile Config（theme / visibility / bgPosX）——读写走 ui-settings
//    公共边界（ctx.configForms），持久化由 Host settings 承担。
// 2. 皮肤库宿主侧：~/.dsh/dream-skins/<id>/{skin.json,background.*}
//    的清单/资产服务 + 导入/删除路由（webServer.register exact 路由，loopback-only）。
// 3. DreamSkin.cc 市场代理（v0.4）：浏览器 CORS 只放行 dreamskin.cc，列表/缩略图/
//    下载必须由 Node 侧转发；下载包校验 sha256（= packageSha256）、解包只取
//    theme.json + background.*（Codex Safe CSS 的 theme.css 丢弃——DSH 自带 scrim 骨架）。
import z from "@deepseek-ai/schemastery";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

/** 内置主题 id（M1 只移植 gothic-void-crusade）+ 关闭态。 */
export const THEME_IDS = ["off", "gothic-void-crusade"];

/**
 * theme：任意字符串——内置 id 或导入的皮肤 id（导入集是运行时的，
 * 无法进静态 schema；未知 id 客户端安全退化为 off）。
 * bgPosX：v10 起不再使用（背景固定居中）；visibility：v0.5.0 起不再使用（滑杆已移除，
 * 收敛为黄金预设）。两个字段均保留以免历史持久化值触发 schema 校验失败，值被忽略。
 */
export const Config = z.object({
  theme: z.string().default("off").volatile(),
  visibility: z.number().min(0).max(100).default(75).volatile(),
  bgPosX: z.number().min(-1).max(100).default(-1).volatile(),
});

/** 导入皮肤的用户目录（跨插件更新存活）。 */
const SKINS_DIR = join(homedir(), ".dsh", "dream-skins");
/** 包内内置主题图（themes/<id>/<image>）——经自有 immutable 路由供图，
 *  绕开 Desktop forwarder 对 /plugins/ 的 no-store 改写（大图每次重绘
 *  重新拉取 = 画布闪烁源）。 */
const PKG_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const BUILTIN_DIR = join(PKG_DIR, "themes");
const builtinMap = new Map();
async function indexBuiltins() {
	builtinMap.clear();
	if (!existsSync(BUILTIN_DIR)) return;
	for (const entry of await readdir(BUILTIN_DIR, { withFileTypes: true })) {
		if (!entry.isDirectory() || !ID_RE.test(entry.name)) continue;
		try {
			const theme = JSON.parse(await readFile(join(BUILTIN_DIR, entry.name, "theme.json"), "utf8"));
			const image = typeof theme.image === "string" ? theme.image : "";
			if (!IMAGE_EXT_RE.test(image) || !IMAGE_RE.test(image)) continue;
			const imagePath = join(BUILTIN_DIR, entry.name, image);
			const st = await stat(imagePath);
			builtinMap.set(entry.name, {
				path: imagePath,
				ext: image.split(".").pop().toLowerCase(),
				rev: `${st.size}-${Math.floor(st.mtimeMs)}`,
			});
		} catch {
			/* 单个内置主题缺图跳过 */
		}
	}
}
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const IMAGE_RE = /^[\w.-]+$/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;
const MIME_OF = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

export const inject = ["webServer"];

/** loopback-only 守卫（导入/删除是本机操作；远端浏览器拒绝）。 */
const isLoopback = (req) => {
	const addr = req.socket?.remoteAddress ?? "";
	return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
};

const json = (res, status, body) => {
	const payload = JSON.stringify(body);
	res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
	res.end(payload);
};

/** 读 JSON body（上限保护；畸形返回 null）。 */
async function readJson(req, maxBytes = 16 * 1024 * 1024) {
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > maxBytes) {
			req.destroy();
			return null;
		}
		chunks.push(chunk);
	}
	try {
		const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

/** 读取全部导入清单（目录不存在 = 空表）。 */
async function listSkins() {
	if (!existsSync(SKINS_DIR)) return [];
	const out = [];
	for (const entry of await readdir(SKINS_DIR, { withFileTypes: true })) {
		if (!entry.isDirectory() || !ID_RE.test(entry.name)) continue;
		try {
			const manifest = JSON.parse(await readFile(join(SKINS_DIR, entry.name, "skin.json"), "utf8"));
			if (manifest?.id === entry.name && typeof manifest.image === "string") {
				const imagePath = join(SKINS_DIR, entry.name, manifest.image);
				const st = await stat(imagePath);
				manifest.rev = `${st.size}-${Math.floor(st.mtimeMs)}`;
				out.push(manifest);
			}
		} catch {
			/* 损坏的清单跳过，不殃及其他 */
		}
	}
	return out;
}

/** id slug 化（导入名 → 目录名；CJK 等无拉丁字符时回退 fallback）。 */
const slugify = (s, fallback = "skin") => {
	const out = String(s)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 64);
	return ID_RE.test(out) ? out : fallback;
};

/* ---------- 颜色归一（任意 CSS 色 → #rrggbb；失败返回 null） ----------
 * dreamskin.cc 的 colors.* 允许 #rrggbbaa / rgba() / hsl()；客户端的
 * hexToRgbArr 只认 6 位 hex，不归一会静默回退到默认底色。 */
function colorToHex(value) {
	if (typeof value !== "string") return null;
	const s = value.trim().toLowerCase();
	let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
	if (m) {
		let h = m[1];
		if (h.length <= 4) h = [...h].map((c) => c + c).join("");
		return h.slice(0, 6);
	}
	m = /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)/.exec(s);
	if (m) return [1, 2, 3].map((i) => Math.round(Math.min(255, Math.max(0, Number(m[i])))).toString(16).padStart(2, "0")).join("");
	m = /^hsla?\(\s*([\d.]+)(?:deg)?\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%/.exec(s);
	if (m) {
		const h = Number(m[1]) / 360, sa = Number(m[2]) / 100, l = Number(m[3]) / 100;
		const f = (n) => {
			const k = (n + h * 12) % 12;
			const a = sa * Math.min(l, 1 - l);
			return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
		};
		return [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("");
	}
	return null;
}
const normColors = (colors) => {
	const out = {};
	for (const key of ["background", "panel", "panelAlt", "accent", "accentAlt", "secondary", "highlight", "text", "muted", "line"]) {
		const hex = colorToHex(colors?.[key]);
		if (hex !== null) out[key] = `#${hex}`;
	}
	return out;
};

/** 焦点数值解析：空值返回 null，合法数值 clamp 到 [0, 1]。 */
const parseFocus = (v) => {
	if (v === null || v === undefined || v === "") return null;
	const n = Number(v);
	return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
};

/** 落盘一份皮肤（/import 与 gallery-import 共用）：指定 targetId 时原地覆盖更新，否则重名追加序号防覆盖。 */
async function writeSkin({ id, targetId = null, name, appearance, fx, fy, imageExt, imageBytes, colors, extra = {} }) {
	let target;
	if (typeof targetId === "string" && ID_RE.test(targetId)) {
		target = targetId;
	} else {
		target = slugify(id, slugify(name, "skin"));
		if (!ID_RE.test(target)) target = "skin";
		if (existsSync(join(SKINS_DIR, target))) {
			for (let n = 2; n < 1000; n++) {
				const cand = `${target}-${n}`;
				if (!ID_RE.test(cand)) break;
				if (!existsSync(join(SKINS_DIR, cand))) {
					target = cand;
					break;
				}
			}
		}
	}
	const pfx = parseFocus(fx);
	const pfy = parseFocus(fy);
	const focusExplicit = pfx !== null || pfy !== null;
	const manifest = {
		id: target,
		name: String(name ?? "").trim().slice(0, 64) || "Imported skin",
		appearance: ["dark", "light", "adaptive"].includes(appearance) ? appearance : "adaptive",
		fx: focusExplicit ? (pfx ?? 0.5) : null,
		fy: focusExplicit ? (pfy ?? 0.5) : null,
		focusExplicit,
		image: `background.${imageExt}`,
		colors: typeof colors === "object" && colors !== null ? colors : {},
		...extra,
	};
	await mkdir(join(SKINS_DIR, target), { recursive: true });
	await writeFile(join(SKINS_DIR, target, manifest.image), imageBytes);
	await writeFile(join(SKINS_DIR, target, "skin.json"), JSON.stringify(manifest, null, "\t"));
	return manifest;
}

/* ---------- DreamSkin.cc 代理 ---------- */
const DREAMSKIN_API = "https://api.dreamskin.cc/v1";
const DREAMSKIN_VER_RE = /^ver_[a-z0-9]{8,64}$/;
const MAX_PACKAGE_BYTES = 32 * 1024 * 1024;
const UPSTREAM_UA = "dsh-dream-skin-gallery/0.5 (+https://github.com/DamonYanglong/dsh-dream-skin)";
/** 上游 2026-12 实测：sort ∈ recent|popular|favorites|trending|discover|featured；
 *  省略 = 站方默认推荐（显式传 recommended 会 400 invalid_sort）。 */
const GALLERY_SORTS = new Set(["recent", "popular", "favorites", "trending", "discover", "featured"]);

async function upstream(url, { as = "json", maxBytes = 4 * 1024 * 1024, timeoutMs = 20000 } = {}) {
	const response = await fetch(url, {
		headers: { "user-agent": UPSTREAM_UA, accept: as === "json" ? "application/json" : "*/*" },
		signal: AbortSignal.timeout(timeoutMs),
	});
	if (!response.ok) throw new Error(`dreamskin ${response.status} ${response.statusText}`);
	const declared = Number(response.headers.get("content-length") ?? 0);
	if (declared > maxBytes) throw new Error(`upstream too large: ${declared} > ${maxBytes}`);
	const buffer = Buffer.from(await response.arrayBuffer());
	if (buffer.length > maxBytes) throw new Error(`upstream too large: ${buffer.length} > ${maxBytes}`);
	if (as === "json") return JSON.parse(buffer.toString("utf8"));
	return { buffer, type: response.headers.get("content-type") ?? "application/octet-stream" };
}

/** 幂等 GET 的一次自动重试（2026-12-18）：上游偶发瞬时失败——连接失败或 5xx，紧接着
 *  再请求就成功（当日多次实测：首次 502 / fetch failed，几秒后 200）。列表请求失败时
 *  用户此前只能改排序才会重新加载。只重试一次、间隔很短，把这类失败变成用户无感的一拍
 *  延迟；4xx 是确定的坏请求（例如不支持的 sort），不重试。 */
async function upstreamJsonRetry(url, { retries = 1, delayMs = 700 } = {}) {
	let last;
	for (let attempt = 0; ; attempt += 1) {
		try {
			return await upstream(url);
		} catch (error) {
			last = error;
			if (attempt >= retries || /^dreamskin 4\d\d\b/.test(String(error?.message ?? ""))) throw last;
			await new Promise((resolve) => setTimeout(resolve, delayMs));
		}
	}
}

/** 列表项瘦身（面板卡片所需字段；缩略图走自有代理路由保持同源与缓存）。 */
const slimTheme = (it) => ({
	id: it.id,
	themeId: it.themeId,
	name: it.name,
	author: it.authorDisplayName,
	license: it.license,
	version: it.version,
	appearance: it.displayMeta?.appearance,
	fx: it.displayMeta?.art?.focusX,
	fy: it.displayMeta?.art?.focusY,
	downloads: it.downloadCount,
	bytes: it.packageBytes,
	sha256: it.packageSha256,
	tags: Array.isArray(it.tags) ? it.tags.slice(0, 6) : [],
	featured: it.featured === true,
	applyCompatible: it.applyCompatible !== false,
	thumb: `api/dsh-dream-skin-gallery/gallery-thumb?id=${encodeURIComponent(it.id)}`,
});

/** 缩略图内存缓存（LRU 近似：超限删最旧；上游本身 max-age=86400）。 */
const thumbCache = new Map();
const THUMB_CACHE_MAX = 120;

/** 后台预热一页缩略图（并发 4；失败静默——<img> 请求会再试一次）。 */
async function warmThumbs(ids) {
	const queue = [...new Set(ids)].filter((id) => DREAMSKIN_VER_RE.test(id) && !thumbCache.has(`${id}:home`));
	const worker = async () => {
		for (let id; (id = queue.shift()) !== undefined;) {
			try {
				const { buffer, type } = await upstream(`${DREAMSKIN_API}/themes/${id}/preview/thumbnail?variant=home`, { as: "bytes", maxBytes: 2 * 1024 * 1024, timeoutMs: 15000 });
				if (thumbCache.size >= THUMB_CACHE_MAX) thumbCache.delete(thumbCache.keys().next().value);
				thumbCache.set(`${id}:home`, { buffer, type });
			} catch {
				/* 预热失败不影响列表 */
			}
		}
	};
	await Promise.all([worker(), worker(), worker(), worker()]);
}

/** ZIP 读取（central directory 定位；method 0 直读、8 走 inflateRawSync；zip64 拒绝）。
 *  兼容扁平包与单层顶层目录包；拦截 .. / 绝对路径 / 盘符 / __MACOSX / ._* 资源叉。 */
function readZipEntries(buffer) {
	const n = buffer.length;
	let eocd = -1;
	for (let i = n - 22; i >= Math.max(0, n - 65558); i--) {
		if (buffer.readUInt32LE(i) === 0x06054b50 && i + 22 + buffer.readUInt16LE(i + 20) === n) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error("not a zip archive");
	const count = buffer.readUInt16LE(eocd + 10);
	const cdSize = buffer.readUInt32LE(eocd + 12);
	const cdOffset = buffer.readUInt32LE(eocd + 16);
	if (count === 0xffff || cdOffset === 0xffffffff) throw new Error("zip64 archive unsupported");
	if (cdOffset + cdSize > eocd) throw new Error("bad central directory");
	const candidates = [];
	let ptr = cdOffset;
	for (let k = 0; k < count; k++) {
		if (buffer.readUInt32LE(ptr) !== 0x02014b50) throw new Error("bad central directory entry");
		const method = buffer.readUInt16LE(ptr + 10);
		const csize = buffer.readUInt32LE(ptr + 20);
		const nameLen = buffer.readUInt16LE(ptr + 28);
		const extraLen = buffer.readUInt16LE(ptr + 30);
		const commentLen = buffer.readUInt16LE(ptr + 32);
		const localOff = buffer.readUInt32LE(ptr + 42);
		const name = buffer.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8").replaceAll("\\", "/");
		ptr += 46 + nameLen + extraLen + commentLen;
		if (!name || name.endsWith("/")) continue;
		// 拦截绝对路径、Windows 盘符、路径穿越与 macOS 资源叉
		if (name.startsWith("/") || /^[a-z]:/i.test(name)) continue;
		const parts = name.split("/");
		if (parts.some((seg) => !seg || seg === "." || seg === ".." || seg === "__MACOSX")) continue;
		if (parts[parts.length - 1].startsWith("._")) continue;
		if (parts.length > 2) continue;
		candidates.push({ name, parts, method, csize, localOff });
	}
	const singleDir = candidates.length > 0 && candidates.every((c) => c.parts.length === 2 && c.parts[0] === candidates[0].parts[0]);
	const entries = new Map();
	for (const e of candidates) {
		const outName = singleDir ? e.parts[1] : e.parts.length === 1 ? e.parts[0] : null;
		if (outName === null) continue;
		if (buffer.readUInt32LE(e.localOff) !== 0x04034b50) throw new Error("bad local header");
		const start = e.localOff + 30 + buffer.readUInt16LE(e.localOff + 26) + buffer.readUInt16LE(e.localOff + 28);
		if (start + e.csize > n) throw new Error("bad zip entry bounds");
		const raw = buffer.subarray(start, start + e.csize);
		if (e.method === 0) entries.set(outName, raw);
		else if (e.method === 8) entries.set(outName, inflateRawSync(raw, { maxOutputLength: 64 * 1024 * 1024 }));
		else throw new Error(`unsupported compression method ${e.method}`);
	}
	return entries;
}

/** 下载并导入一个市场主题：元数据校验 → ZIP sha256 → 解包取 theme.json + 背景 → 落盘。 */
async function importFromGallery(verId) {
	if (!DREAMSKIN_VER_RE.test(verId)) throw new Error("bad theme version id");
	const meta = await upstream(`${DREAMSKIN_API}/themes/${encodeURIComponent(verId)}`);
	if (meta.id !== verId) throw new Error("theme id mismatch");
	if (meta.applyCompatible === false) throw new Error("theme is not apply-compatible");
	if (!(Number(meta.packageBytes) > 0) || Number(meta.packageBytes) > MAX_PACKAGE_BYTES) throw new Error("package size out of range");
	const { buffer } = await upstream(`${DREAMSKIN_API}/themes/${encodeURIComponent(verId)}/download`, { as: "bytes", maxBytes: MAX_PACKAGE_BYTES, timeoutMs: 60000 });
	const sha = createHash("sha256").update(buffer).digest("hex");
	if (typeof meta.packageSha256 === "string" && meta.packageSha256.toLowerCase() !== sha) throw new Error("package sha256 mismatch");
	const entries = readZipEntries(buffer);
	const themeName = ["theme.json"].find((f) => entries.has(f));
	if (!themeName) throw new Error("theme.json missing in package");
	const theme = JSON.parse(entries.get(themeName).toString("utf8"));
	const imageEntry = [...entries.keys()].find((f) => f === theme.image) ?? [...entries.keys()].find((f) => /^background\.(jpe?g|png|webp)$/i.test(f)) ?? [...entries.keys()].find((f) => /\.(jpe?g|png|webp)$/i.test(f));
	if (!imageEntry) throw new Error("background image missing in package");
	const imageBytes = entries.get(imageEntry);
	if (imageBytes.length === 0 || imageBytes.length > MAX_IMAGE_BYTES) throw new Error(`background must be 1B..${MAX_IMAGE_BYTES}B`);
	const imageExt = imageEntry.split(".").pop().toLowerCase();
	const appearance = theme.appearance === "dark" || theme.appearance === "light" ? theme.appearance : "adaptive";
	const sourceId = meta.themeId ?? theme.id ?? null;
	// 同一市场主题更新版本时原地覆盖既有目录，不追加 -2/-3 克隆副本
	const existing = sourceId ? (await listSkins()).find((m) => m.sourceId === sourceId) ?? null : null;
	const manifest = await writeSkin({
		id: meta.themeId || theme.id || theme.name || verId,
		targetId: existing?.id ?? null,
		name: theme.name || meta.name || verId,
		appearance,
		fx: theme.art?.focusX ?? meta.displayMeta?.art?.focusX,
		fy: theme.art?.focusY ?? meta.displayMeta?.art?.focusY,
		imageExt,
		imageBytes,
		colors: normColors(theme.colors),
		extra: {
			importedFrom: `DreamSkin.cc · ${meta.authorDisplayName ?? "unknown"}`,
			sourceId,
			versionId: verId,
			license: meta.license ?? null,
			credit: `${theme.name ?? meta.name ?? verId} by ${meta.authorDisplayName ?? "?"} · ${meta.license ?? ""} · https://dreamskin.cc/themes/${verId}`,
		},
	});
	if (existing?.image && existing.image !== manifest.image && IMAGE_RE.test(existing.image)) {
		await rm(join(SKINS_DIR, manifest.id, existing.image), { force: true }).catch(() => {});
	}
	return manifest;
}

export function apply(ctx) {
	const guard = (req, res, method) => {
		if (!isLoopback(req)) {
			json(res, 403, { error: "forbidden: loopback-only" });
			return false;
		}
		if (req.method !== method) {
			json(res, 405, { error: `method not allowed: ${req.method}` });
			return false;
		}
		return true;
	};

	const routes = [
		{
			kind: "exact",
			path: "/api/dsh-dream-skin-gallery/list",
			handler: async (req, res) => {
				if (!guard(req, res, "GET")) return;
				try {
					await indexBuiltins();
					json(res, 200, {
						themes: await listSkins(),
						builtins: [...builtinMap.entries()].map(([id, meta]) => ({ id, rev: meta.rev })),
					});
				} catch (error) {
					json(res, 500, { error: String(error) });
				}
			},
		},
		{
			kind: "exact",
			path: "/api/dsh-dream-skin-gallery/asset",
			handler: async (req, res) => {
				if (!guard(req, res, "GET")) return;
				try {
					const url = new URL(req.url ?? "/", "http://x");
					const id = url.searchParams.get("id") ?? "";
					const file = url.searchParams.get("file") ?? "";
					if (!ID_RE.test(id) || !IMAGE_RE.test(file) || !IMAGE_EXT_RE.test(file)) {
						json(res, 400, { error: "bad id or file" });
						return;
					}
					const bytes = await readFile(join(SKINS_DIR, id, file));
					// URL 带 &v=<rev>（清单 mtime 派生）→ 内容版本化不可变缓存，
					// 缩略图/画布不再每次重绘都重新拉 800KB 图（no-store 会闪）
					res.writeHead(200, {
						"content-type": MIME_OF[file.split(".").pop().toLowerCase()],
						"cache-control": "public, max-age=31536000, immutable",
					});
					res.end(bytes);
				} catch {
					json(res, 404, { error: "not found" });
				}
			},
		},
		{
			kind: "exact",
			path: "/api/dsh-dream-skin-gallery/builtin",
			handler: async (req, res) => {
				if (!guard(req, res, "GET")) return;
				try {
					const url = new URL(req.url ?? "/", "http://x");
					const id = url.searchParams.get("id") ?? "";
					if (!ID_RE.test(id)) {
						json(res, 400, { error: "bad id" });
						return;
					}
					const meta = builtinMap.get(id);
					if (meta === undefined) {
						json(res, 404, { error: "not found" });
						return;
					}
					const bytes = await readFile(meta.path);
					res.writeHead(200, {
						"content-type": MIME_OF[meta.ext] ?? "image/jpeg",
						"cache-control": "public, max-age=31536000, immutable",
					});
					res.end(bytes);
				} catch {
					json(res, 404, { error: "not found" });
				}
			},
		},
		{
			kind: "exact",
			path: "/api/dsh-dream-skin-gallery/import",
			handler: async (req, res) => {
				if (!guard(req, res, "POST")) return;
				const body = await readJson(req);
				if (body === null) {
					json(res, 400, { error: "bad json body" });
					return;
				}
				try {
					const imageExt = String(body.imageExt ?? "").toLowerCase();
					if (!["jpg", "jpeg", "png", "webp"].includes(imageExt)) {
						json(res, 400, { error: "imageExt must be jpg|jpeg|png|webp" });
						return;
					}
					const imageBytes = Buffer.from(String(body.imageBase64 ?? ""), "base64");
					if (imageBytes.length === 0 || imageBytes.length > MAX_IMAGE_BYTES) {
						json(res, 400, { error: `background must be 1B..${MAX_IMAGE_BYTES}B` });
						return;
					}
					const manifest = await writeSkin({
						id: body.id ?? body.name,
						name: body.name,
						appearance: body.appearance,
						fx: body.fx ?? body.art?.focusX,
						fy: body.fy ?? body.art?.focusY,
						imageExt,
						imageBytes,
						colors: normColors(body.colors),
					});
					json(res, 200, manifest);
				} catch (error) {
					json(res, 500, { error: String(error) });
				}
			},
		},
		{
			kind: "exact",
			path: "/api/dsh-dream-skin-gallery/remove",
			handler: async (req, res) => {
				if (!guard(req, res, "POST")) return;
				const body = await readJson(req, 1024 * 1024);
				const id = String(body?.id ?? "");
				if (body === null || !ID_RE.test(id)) {
					json(res, 400, { error: "bad id" });
					return;
				}
				try {
					if (!existsSync(join(SKINS_DIR, id, "skin.json"))) {
						json(res, 404, { error: "not found" });
						return;
					}
					await rm(join(SKINS_DIR, id), { recursive: true, force: true });
					json(res, 200, { removed: id });
				} catch (error) {
					json(res, 500, { error: String(error) });
				}
			},
		},
		{
			// DreamSkin.cc 列表代理（浏览器 CORS 不放行 127.0.0.1，经 Node 转发）
			kind: "exact",
			path: "/api/dsh-dream-skin-gallery/gallery",
			handler: async (req, res) => {
				if (!guard(req, res, "GET")) return;
				try {
					const url = new URL(req.url ?? "/", "http://x");
					const limit = Math.min(48, Math.max(1, Number(url.searchParams.get("limit")) || 24));
					const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
					const sort = url.searchParams.get("sort") ?? "";
					const q = new URLSearchParams({ limit: String(limit), offset: String(offset) });
					if (GALLERY_SORTS.has(sort)) q.set("sort", sort);
					for (const key of ["tag", "q", "appearance", "seed"]) {
						const v = url.searchParams.get(key);
						if (v) q.set(key, v.slice(0, 80));
					}
					const body = await upstreamJsonRetry(`${DREAMSKIN_API}/themes?${q}`);
					const items = (Array.isArray(body.items) ? body.items : []).filter((it) => DREAMSKIN_VER_RE.test(it?.id ?? "")).map(slimTheme);
					json(res, 200, {
						items,
						total: Number(body.total) || 0,
						offset,
						limit,
					});
					void warmThumbs(items.map((it) => it.id));
				} catch (error) {
					json(res, 502, { error: `dreamskin.cc unreachable: ${String(error.message ?? error)}` });
				}
			},
		},
		{
			// 缩略图代理（同源 + 内存缓存；<img> 直连上游亦可，但统一同源便于桌面壳 CSP）
			kind: "exact",
			path: "/api/dsh-dream-skin-gallery/gallery-thumb",
			handler: async (req, res) => {
				if (!guard(req, res, "GET")) return;
				try {
					const url = new URL(req.url ?? "/", "http://x");
					const id = url.searchParams.get("id") ?? "";
					const variant = url.searchParams.get("variant") === "task" ? "task" : "home";
					if (!DREAMSKIN_VER_RE.test(id)) {
						json(res, 400, { error: "bad id" });
						return;
					}
					const key = `${id}:${variant}`;
					let hit = thumbCache.get(key);
					if (hit === undefined) {
						const { buffer, type } = await upstream(`${DREAMSKIN_API}/themes/${id}/preview/thumbnail?variant=${variant}`, { as: "bytes", maxBytes: 2 * 1024 * 1024 });
						hit = { buffer, type };
						if (thumbCache.size >= THUMB_CACHE_MAX) thumbCache.delete(thumbCache.keys().next().value);
						thumbCache.set(key, hit);
					}
					res.writeHead(200, { "content-type": hit.type, "cache-control": "public, max-age=86400" });
					res.end(hit.buffer);
				} catch (error) {
					json(res, 502, { error: `thumb failed: ${String(error.message ?? error)}` });
				}
			},
		},
		{
			// 一键导入：下载 → sha256 校验 → 解包 → 落盘（返回与 /import 同形清单）
			kind: "exact",
			path: "/api/dsh-dream-skin-gallery/gallery-import",
			handler: async (req, res) => {
				if (!guard(req, res, "POST")) return;
				const body = await readJson(req, 64 * 1024);
				const id = String(body?.id ?? "");
				if (body === null || !DREAMSKIN_VER_RE.test(id)) {
					json(res, 400, { error: "bad id" });
					return;
				}
				try {
					json(res, 200, await importFromGallery(id));
				} catch (error) {
					json(res, 502, { error: `import failed: ${String(error.message ?? error)}` });
				}
			},
		},
	];

	ctx.effect(() => {
		const disposers = routes.map((route) => ctx.webServer.register(route));
		return () => {
			for (const dispose of disposers) dispose?.();
		};
	}, "dsh-dream-skin-gallery: skin library routes");
}
