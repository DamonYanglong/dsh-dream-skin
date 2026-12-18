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
const { parseColorToRgb, deriveTokens } = vm.runInContext(`${source}\n;({ parseColorToRgb, deriveTokens })`, sandbox, { filename: "20-color.js" });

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

if (errors.length > 0) {
	for (const e of errors) console.error(`[V8] verify-color: ${e}`);
	process.exit(1);
}
console.log("verify-color: OK");
