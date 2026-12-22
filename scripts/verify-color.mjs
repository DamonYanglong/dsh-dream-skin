#!/usr/bin/env node
/**
 * verify-color — 颜色解析与调色板推导的单元守卫（V8）。
 *
 * 背景（2026-12-18）：已发布的 0.4.0 只按 #hex 解析皮肤清单里的 accent/text/muted，
 * 遇到 hsl() 字符串时 rgbToHsl(null) 抛 "object null is not iterable"，导入皮肤上不了妆、
 * 面板白屏。当时的冒烟桩喂的是 hex，喂不出这个崩溃——所以这里直接对纯函数做表驱动验证。
 *
 * 守卫对象：src/client/20-color.js（纯函数模块，无 DOM/网络依赖，可在 vm 里直接求值）。
 * [V8] 违规输出 `[V8] verify-color: <detail>` 并 exit 1；全绿输出 PASS 行。
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = readFileSync(join(root, "src/client/20-color.js"), "utf8");
const sandbox = {};
vm.createContext(sandbox);
/** 模块是「构建期内联、零 import/export」的平铺脚本：求值后按名取函数。 */
const { parseColorToRgb, deriveTokens, relLum } = vm.runInContext(`${source}\n;({ parseColorToRgb, deriveTokens, relLum })`, sandbox, { filename: "20-color.js" });

const errors = [];
const pass = (msg) => console.log(`  PASS ${msg}`);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b, tol = 1) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);

/** 独立参考实现（W3C CSS Color 3 / HSL → RGB），避免「用被测函数验证被测函数」。 */
function refHslToRgb(h, s, l) {
	h = ((h % 360) + 360) % 360;
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = l - c / 2;
	const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
	return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
const ref = (h, s, l) => refHslToRgb(h, s, l).map((v) => Math.round(v));
/** 调用被测函数：任何输入都不允许抛。 */
const call = (input) => {
	try {
		return { ok: true, value: parseColorToRgb(input) };
	} catch (error) {
		return { ok: false, error };
	}
};

// ── 1. 合法输入：hex 与 hsl 的各种写法都应解析，且与独立参考实现一致 ──
const ACCENT_HSL = [27.4, 0.598, 0.62];
const valid = [
	["#cdd7e1", [205, 215, 225]],
	["cdd7e1", [205, 215, 225]],
	["  #CDD7E1  ", [205, 215, 225]],
	["hsl(27.4 59.8% 62.0%)", ref(...ACCENT_HSL)],
	["hsl(27.4, 59.8%, 62.0%)", ref(...ACCENT_HSL)],
	["hsl(27.4deg 59.8% 62.0%)", ref(...ACCENT_HSL)],
	["hsl(27.4 59.8% 62.0% / 0.28)", ref(...ACCENT_HSL)],
	["hsla(27.4, 59.8%, 62.0%, 0.28)", ref(...ACCENT_HSL)],
	["HSL(27.4 59.8% 62.0%)", ref(...ACCENT_HSL)],
	["hsl(225.2 6.8% 90.0%)", ref(225.2, 0.068, 0.9)],
	["hsl(0 100% 50%)", [255, 0, 0]],
	["hsl(360 100% 50%)", [255, 0, 0]],
];
for (const [input, expected] of valid) {
	const r = call(input);
	if (!r.ok) errors.push(`合法输入抛异常: ${JSON.stringify(input)} → ${r.error?.message}`);
	else if (!near(r.value, expected)) errors.push(`解析结果不符: ${JSON.stringify(input)} → ${JSON.stringify(r.value)}，期望约 ${JSON.stringify(expected)}`);
}
if (!errors.length) pass(`合法输入 ${valid.length} 例（hex / hsl 空格与逗号语法 / deg / alpha / 大小写）`);

// ── 2. 非法与畸形输入：一律返回 null，绝不抛 ──
const weird = [null, undefined, 42, -1, NaN, {}, [], ["#cdd7e1"], () => "", Symbol("s"), BigInt(7), true,
	"", "   ", "#fff", "#12345", "#1234567", "##cdd7e1", "cdd7e", "xyzxyz",
	"rgb(1, 2, 3)", "rgba(1,2,3,0.5)", "var(--x)", "transparent", "red",
	"hsl(", "hsl)", "hsl(20 50%)", "hsl(a b% c%)", "hsl(20 50% 30% garbage)", "hsl(20 50% 30%) extra", "hsl(-- 50% 30%)", "hsl(1e 50% 30%)", "hsl(20;50%;30%)"];
for (const input of weird) {
	const r = call(input);
	if (!r.ok) errors.push(`畸形输入抛异常: ${String(typeof input === "symbol" ? input.toString() : JSON.stringify(input) ?? input)} → ${r.error?.message}`);
	else if (r.value !== null) errors.push(`畸形输入应返回 null: ${JSON.stringify(String(input))} → ${JSON.stringify(r.value)}`);
}
// 随机垃圾串：任何字符组合都不许抛
let seed = 20261218;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const alphabet = "hsldeg()%,./ #0123456789abcdefABCDEF+-_\n\t";
for (let i = 0; i < 2000; i += 1) {
	let s = "";
	const n = Math.floor(rand() * 24);
	for (let j = 0; j < n; j += 1) s += alphabet[Math.floor(rand() * alphabet.length)];
	const r = call(s);
	if (!r.ok) { errors.push(`随机串抛异常: ${JSON.stringify(s)} → ${r.error?.message}`); break; }
	if (r.value !== null && !(Array.isArray(r.value) && r.value.length === 3 && r.value.every((v) => Number.isInteger(v) && v >= 0 && v <= 255))) { errors.push(`随机串返回了非法 rgb: ${JSON.stringify(s)} → ${JSON.stringify(r.value)}`); break; }
}
if (!errors.length) pass(`畸形输入 ${weird.length} 例 + 随机串 2000 例：全部返回 null 或合法 rgb，零异常`);

// ── 3. 「解析失败」必须等价于「字段缺席」──
const base = [6, 27, 57];
const absent = deriveTokens({ background: "#061B39" }, base);
const broken = deriveTokens({ background: "#061B39", text: "rgb(1, 2, 3)", muted: "not-a-color", accent: "var(--x)" }, base);
if (!eq(absent, broken)) errors.push(`解析失败与字段缺席的输出不一致: ${JSON.stringify({ absent, broken }).slice(0, 300)}`);
else pass("解析失败 ≡ 字段缺席（走同一套派生兜底）");

// ── 4. hsl 清单：accent 的色相要被真正解析（而不是静默退回底色色相）──
const manifest = { background: "#cdd7e1", text: "hsl(225.2 6.8% 90.0%)", muted: "hsl(225.2 5.4% 72.0%)", accent: "hsl(27.4 59.8% 62.0%)" };
const tokens = deriveTokens(manifest, parseColorToRgb(manifest.background));
const brand = tokens["--dsw-alias-state-business-primary"];
if (!/^hsl\(27\.4 /.test(brand.dark)) errors.push(`accent(hsl) 未被解析，brand 暗壳值=${brand.dark}`);
else pass("hsl accent 被解析（brand 色相 27.4，而非底色色相）");
const label = tokens["--dsw-alias-label-primary"];
if (label.dark !== "hsl(225.2 6.8% 90.0%)") errors.push(`暗壳 label 应透传明亮的 hsl 源文字色，实际 ${label.dark}`);
else pass("hsl text 透传进暗壳 label");

// ── 5. 透传进 CSS 的值必须是合法 CSS 颜色（不带 # 的 hex 要补 #）──
const PLAUSIBLE = /^(#[0-9a-fA-F]{3,8}|hsla?\(|rgba?\(|var\()/;
const bare = deriveTokens({ background: "#061B39", text: "352970", muted: "a9d5e8" }, base);
const bareLabel = bare["--dsw-alias-label-primary"];
if (bareLabel.light !== "#352970") errors.push(`不带 # 的 hex 透传时应规范为 "#352970"，实际 ${JSON.stringify(bareLabel.light)}`);
else pass("不带 # 的 hex 透传时补回 #（写进 CSS 的值合法）");
for (const [name, colors] of [["hsl 清单", manifest], ["hex 清单", { background: "#061B39", text: "#F2FDFF", muted: "#A9D5E8", accent: "#39E5E0" }], ["裸 hex 清单", { background: "#061B39", text: "352970", muted: "a9d5e8", accent: "39e5e0" }]]) {
	const t = deriveTokens(colors, parseColorToRgb(colors.background));
	for (const [token, pair] of Object.entries(t)) {
		for (const shell of ["light", "dark"]) {
			if (typeof pair[shell] !== "string" || !PLAUSIBLE.test(pair[shell])) errors.push(`${name}: ${token}.${shell} 不是合法 CSS 颜色 → ${JSON.stringify(pair[shell])}`);
		}
	}
}
if (!errors.length) pass("三套清单产出的全部 token 值均为合法 CSS 颜色");

// ── 6. [V9] R4 页签文字的混色比例：按最坏情况算出的对比度必须达标（小字 AA ≥ 4.5:1）──
// 承托面是「白色半透明盖在背景图上」：在 sRGB 空间按 alpha 合成再换算亮度。最坏情况取三样：
// 背景图最暗的图块（亮度 0.13）、最亮的主色（#39E5E0，初音皮肤的原始 accent）、最浅的三级
// 文字色（150,156,166）；一级文字色取官方浅色壳原值（30,35,41）。比例与 alpha 都从
// skeleton.css 的 R4 规则里读，改了样式这里自动跟着算。
{
	const css = readFileSync(join(root, "src/client/skeleton.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const GATE = "html[data-dsb-on]:not(:has(body[data-ds-dark-theme]))";
	const A = '[data-phase="active"] [data-slot="conversation.header"] > header';
	const rulesOf = (needle) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim().startsWith(GATE) && m[1].includes(needle)).map((m) => m[2]);
	const surface = rulesOf(A).find((b) => /background\s*:/.test(b) && /backdrop-filter\s*:/.test(b)) ?? "";
	const alpha = Number(/background\s*:\s*rgb\(\s*(?:255\s+255\s+255|var\(--dsb-l-rgb\))\s*\/\s*([\d.]+)\s*\)/.exec(surface)?.[1] ?? NaN);
	const mixOf = (state) => {
		const body = rulesOf(`[aria-selected="${state}"]`).find((b) => /color\s*:\s*color-mix/.test(b)) ?? "";
		const m = /color\s*:\s*color-mix\(\s*in srgb\s*,\s*var\([^)]+\)\s+(\d+)%\s*,\s*var\(--dsw-alias-label-primary\)\s*\)/.exec(body);
		return m ? Number(m[1]) / 100 : NaN;
	};
	// sRGB 分量（0–1）→ 亮度；lin8 处理 0–255 的颜色分量（本守卫第一版把 0–1 的合成结果喂给了 lin8，
	// 底色亮度算成接近 0——量纲不同的两个入口必须分开命名）
	const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
	const lin8 = (c) => lin(c / 255);
	const srgbOf = (L) => (L <= 0.0031308 ? L * 12.92 : 1.055 * L ** (1 / 2.4) - 0.055);
	const lum = ([r, g, b]) => 0.2126 * lin8(r) + 0.7152 * lin8(g) + 0.0722 * lin8(b);
	const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
	const INK = [30, 35, 41];
	const mix = (token, p) => token.map((v, i) => p * v + (1 - p) * INK[i]);
	if (!(alpha > 0) || alpha >= 1) errors.push(`[V9] R4 承托面 alpha 读不到或不在 (0,1)：${alpha}`);
	else {
		// --dsb-l-rgb 最坏浅调（L=97% 或内置 gothic 248 243 230）的 sRGB 下界约 0.95（比纯白 1.0 更保守）
		const tintSrgb = surface.includes("var(--dsb-l-rgb)") ? 0.95 : 1;
		const bandDark = lin(srgbOf(0.13) * (1 - alpha) + tintSrgb * alpha); // 盖在最暗的图块上（亮度 0.13）
		const bandMid = lin(srgbOf(0.4) * (1 - alpha) + tintSrgb * alpha); // 盖在中亮图块上（亮度 0.4，实测中位数）
		for (const [label, state, token] of [["选中（最亮主色）", "true", [57, 229, 224]], ["未选中（最浅三级色）", "false", [150, 156, 166]]]) {
			const p = mixOf(state);
			if (!(p >= 0 && p <= 1)) { errors.push(`[V9] R4 页签文字 aria-selected=${state} 的混色比例读不到`); continue; }
			const c = lum(mix(token, p));
			const cd = contrast(c, bandDark), cm = contrast(c, bandMid);
			if (cm < 4.5 || cd < 4.5) errors.push(`[V9] R4 页签文字${label}对比度不达标：中亮底 ${cm.toFixed(2)}:1、最暗底 ${cd.toFixed(2)}:1（要求 ≥ 4.5）`);
			else pass(`R4 页签文字${label}：中亮底 ${cm.toFixed(1)}:1、最暗底 ${cd.toFixed(1)}:1（承托面 alpha ${alpha}，混色 ${(p * 100).toFixed(0)}%）`);
		}
	}
}

// ── 7. [V10] 全色相浅色壳 brand/link 相对亮度封顶（防青/绿/黄皮肤在浅底发虚）──
{
	const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
	const hues = [0, 60, 120, 180, 240, 300];
	let minMid = Infinity;
	let minLight = Infinity;
	let maxLumSeen = 0;
	for (const hue of hues) {
		const accent = `hsl(${hue} 90% 60%)`;
		const t = deriveTokens({ background: "#eef2f6", accent }, [238, 242, 246]);
		const brandLight = t["--dsw-alias-state-business-primary"].light;
		const linkLight = t["--dsw-alias-link"].light;
		if (brandLight !== linkLight) errors.push(`[V10] 色相 ${hue}° 的 brand 与 link 浅壳值不一致: ${brandLight} vs ${linkLight}`);
		const rgb = parseColorToRgb(brandLight);
		if (!rgb) { errors.push(`[V10] 色相 ${hue}° 的浅壳 brand 无法解析: ${brandLight}`); continue; }
		const L = relLum(rgb);
		maxLumSeen = Math.max(maxLumSeen, L);
		const cMid = contrast(L, 0.30);
		const cLight = contrast(L, 0.74);
		minMid = Math.min(minMid, cMid);
		minLight = Math.min(minLight, cLight);
		if (L > 0.045) errors.push(`[V10] 色相 ${hue}° 浅壳 brand=${brandLight} 相对亮度 ${L.toFixed(4)} > 0.045`);
		if (cMid < 3.6 || cLight < 8.0) errors.push(`[V10] 色相 ${hue}° 浅壳 brand=${brandLight} 对比度不足（0.30 底 ${cMid.toFixed(2)}:1、0.74 底 ${cLight.toFixed(2)}:1）`);
	}
	if (!errors.some((e) => e.startsWith("[V10]"))) {
		pass(`全色相 (${hues.join("/")}) 浅壳 brand 亮度封顶 OK（maxLum=${maxLumSeen.toFixed(4)} ≤ 0.045，0.30 底 ≥ ${minMid.toFixed(2)}:1，0.74 底 ≥ ${minLight.toFixed(2)}:1）`);
	}
}

if (errors.length > 0) {
	for (const e of errors) console.error(`[V8] verify-color: ${e}`);
	process.exit(1);
}
console.log("verify-color: OK");
