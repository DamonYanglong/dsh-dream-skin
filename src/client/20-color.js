/*
 * 20-color.js — 颜色工具与调色板推导（纯函数）。
 * 职责：颜色字符串解析（parseColorToRgb：hex / hsl → rgb）；hex/hsl/亮度换算；
 *   上游 derivePalettes 移植；deriveTokens；withSidebarFill。
 * 不引用：DOM、网络、ctx；不持有状态。
 */
/* ---------- 小工具 ---------- */

/* ---------- 调色板推导（移植 zcode-dream-skin/scripts/import-theme.mjs
 * derivePalettes——上游已踩平的坑：源文字色只进亮度合格的外壳；
 * 全部角色色 HSL 定亮度，暗/浅双壳各一套）。---------- */

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** "#rrggbb" → [r,g,b]；非法返回 null。 */
function hexToRgbArr(hex) {
	const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? "").trim());
	if (!m) return null;
	const n = parseInt(m[1], 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * 颜色字符串 → [r,g,b] 整数；无法解析返回 null，任何输入都不抛。
 * 接受 "#rrggbb" / "rrggbb"，以及 "hsl(H S% L%)"（空格与逗号两种语法；H 可带
 * deg 后缀；hsla 前缀与结尾的 "/ <alpha>" 或 ", <alpha>" 容忍并忽略）。
 * 回归背景（2026-12-18 确认；已发布的 0.4.0 仍存在）：真实皮肤清单
 * ~/.dsh/dream-skins/<id>/skin.json 的 text/muted/accent 是 hsl() 字符串，而
 * derivePalettes 此前只经 hexToRgbArr（只认 #rrggbb）解析 → null 进 rgbToHsl
 * 数组解构抛 "object null is not iterable"（调用栈 rgbToHsl → derivePalettes →
 * themeDefOf → sync）→ 皮肤上不了妆；themeDefOf 又在面板渲染路径被调用 →
 * 面板整块白屏。
 */
function parseColorToRgb(input) {
	if (typeof input !== "string") return null;
	const str = input.trim();
	const hex = hexToRgbArr(str);
	if (hex) return hex;
	const m = /^hsla?\(\s*([+-]?[\d.]+)(?:deg)?\s*(?:,|\s)\s*([+-]?[\d.]+)%\s*(?:,|\s)\s*([+-]?[\d.]+)%\s*(?:\s*(?:\/|,)\s*[\d.]+%?\s*)?\)$/i.exec(str);
	if (!m) return null;
	const h = Number(m[1]);
	const s = clamp01(Number(m[2]) / 100);
	const l = clamp01(Number(m[3]) / 100);
	if (!Number.isFinite(h) || !Number.isFinite(s) || !Number.isFinite(l)) return null;
	const [r, g, b] = hslToRgbArr([h, s, l]);
	return [Math.round(r), Math.round(g), Math.round(b)];
}

/**
 * 源色若要透传进 CSS，用哪个字符串：原写法本身是合法 CSS 颜色（#hex / hsl()）
 * 时原样使用；parseColorToRgb 另接受不带 # 的 hex（"352970"），那不是合法 CSS，
 * 这里补回 # 并规范为小写六位。解析失败（rgb 为 null）不透传，返回 null。
 */
const cssColorOf = (raw, rgb) => {
	if (!rgb) return null;
	const str = String(raw).trim();
	if (/^(#|hsla?\()/i.test(str)) return str;
	return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
};

/** [r,g,b] → [h(0-360), s(0-1), l(0-1)]。 */
function rgbToHsl([r, g, b]) {
	r /= 255; g /= 255; b /= 255;
	const max = Math.max(r, g, b), min = Math.min(r, g, b);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, l];
	const d = max - min;
	const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	let h;
	if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
	else if (max === g) h = ((b - r) / d + 2) * 60;
	else h = ((r - g) / d + 4) * 60;
	return [h, sat, l];
}

/** [h,s,l] → [r,g,b]。 */
function hslToRgbArr([h, s, l]) {
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const hp = (((h % 360) + 360) % 360) / 60;
	const x = c * (1 - Math.abs((hp % 2) - 1));
	const [r1, g1, b1] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x]
		: hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
	const m = l - c / 2;
	return [(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255];
}

/** WCAG 相对亮度。 */
function relLum(rgb) {
	const lin = (u) => {
		u /= 255;
		return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
	};
	return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

/**
 * 保持色相与饱和度，二分压低亮度使 WCAG 相对亮度不超过上限。
 * 绿色在相对亮度中权重占 71.5%，青/绿/黄色相在固定 L=38% 时亮度偏高，
 * 浅色壳半透明画布上易发虚；向下取 0.1% 以保 hslCss 舍入后仍不越界。
 */
function clampLightnessForMaxLum(hue, sat, startL, maxRelLum = 0.045) {
	const rHue = Number(hue.toFixed(1));
	const rSat = Number(sat.toFixed(3));
	const lumRounded = (lv) => relLum(hslToRgbArr([rHue, rSat, lv]).map(Math.round));
	const l = clamp01(startL);
	if (lumRounded(l) <= maxRelLum) return l;
	let lo = 0, hi = l;
	for (let i = 0; i < 20; i += 1) {
		const mid = (lo + hi) / 2;
		if (lumRounded(mid) <= maxRelLum) lo = mid;
		else hi = mid;
	}
	let out = Math.floor(lo * 1000) / 1000;
	while (out > 0 && lumRounded(out) > maxRelLum) out = Number((out - 0.001).toFixed(3));
	return Math.max(0, out);
}

/** [h,s,l(,a)] → "hsl(H S% L%)" 或 "hsl(H S% L% / a)"。 */
const hslCss = ([h, s, l], a) =>
	a === undefined
		? `hsl(${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%)`
		: `hsl(${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}% / ${a})`;

/** [h,s,l] → "r g b" 空格三元组（画布 scrim 变量用）。 */
const hslTriplet = (hsl) =>
	hslToRgbArr(hsl)
		.map((v) => Math.round(v))
		.join(" ");

/** "hsl(H S% L%)" 字符串 → "r g b" 三元组（baseTone 已经是 hsl 字符串）。 */
function hslTripletFromString(hslStr) {
	const m = /hsl\(([\d.]+) ([\d.]+)% ([\d.]+)%\)/.exec(hslStr);
	return hslTriplet([Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100]);
}

/**
 * 上游 derivePalettes 的 DSH 移植：以底色（panel 色/图均值）定色相，
 * accent 定强调色相；输出暗/浅双壳的角色色与 scrim 底色。
 */
function derivePalettes(srcColors, baseRgb) {
	const [h, s] = rgbToHsl(baseRgb);
	// 源色一律经 parseColorToRgb（hex 与 hsl 都认）；解析失败 = 该颜色缺席，
	// 走下方既有的派生兜底，与字段不存在时行为一致（2026-12-18 回归：0.4.0
	// 只认 hex，hsl 清单在此抛 "object null is not iterable" → 面板白屏）
	const accentRgb = parseColorToRgb(srcColors?.accent);
	const accentSrc = accentRgb ? rgbToHsl(accentRgb) : null;
	const aHue = accentSrc?.[0] ?? h;
	const aSat = clamp01((accentSrc?.[1] ?? s) * 0.9 + 0.15);

	const sat = (x) => clamp01(s * x);
	// 源文字色只给亮度合格的外壳用（鲸鱼娘 #352970/#030303 进暗壳会不可读）
	const srcText = srcColors?.text;
	const srcMuted = srcColors?.muted;
	const srcTextRgb = parseColorToRgb(srcText);
	const srcMutedRgb = parseColorToRgb(srcMuted);
	// 透传的是「解析成功」的源色，但只有本身即合法 CSS 的写法才原样使用：
	// parseColorToRgb 另接受不带 # 的 hex（"352970"），原样写进 CSS 是非法值
	// → 文字颜色失效；这种情况补回 # 并规范为小写六位（守卫：verify-color）
	const srcTextCss = cssColorOf(srcText, srcTextRgb);
	const srcMutedCss = cssColorOf(srcMuted, srcMutedRgb);
	const darkFg = srcTextCss && relLum(srcTextRgb) >= 0.5 ? srcTextCss : hslCss([h, sat(0.25), 0.9]);
	const darkFgSubtle = srcMutedCss && relLum(srcMutedRgb) >= 0.45 ? srcMutedCss : hslCss([h, sat(0.2), 0.72]);
	const lightFg = srcTextCss && relLum(srcTextRgb) <= 0.62 ? srcTextCss : hslCss([h, sat(0.2), 0.14]);

	const borderHue = aHue;
	return {
		dark: {
			fg: darkFg,
			fgSubtle: darkFgSubtle,
			fgSubtlest: hslCss([h, sat(0.18), 0.58]),
			border: (a) => hslCss([borderHue, aSat, 0.6], a),
			brand: hslCss([aHue, aSat, 0.62]),
			hoverFill: hslCss([aHue, aSat, 0.62], 0.1),
			scrollbar: hslCss([aHue, aSat, 0.62], 0.28),
			scrollbarHover: hslCss([aHue, aSat, 0.62], 0.45),
			baseTone: hslCss([h, sat(0.6), 0.05]),
		},
		light: {
			fg: lightFg,
			fgSubtle: hslCss([h, sat(0.18), 0.36]),
			fgSubtlest: hslCss([h, sat(0.15), 0.52]),
			border: (a) => hslCss([borderHue, aSat, 0.32], a),
			brand: hslCss([aHue, aSat, clampLightnessForMaxLum(aHue, aSat, 0.38, 0.045)]),
			hoverFill: hslCss([aHue, aSat, 0.5], 0.18),
			scrollbar: "var(--dsw-static-neutral-200)",
			scrollbarHover: "var(--dsw-static-neutral-300)",
			baseTone: hslCss([h, sat(0.45), 0.97]),
		},
	};
}

/** 侧栏专用衬底（官方 token：「Sidebar column and title-row background」）：
 *  高不透明度主题色纱，与右侧主区（清透半透明、透出背景图）形成 zds 式的层次差。 */
const withSidebarFill = (tokens) => ({
	...tokens,
	// 官方侧栏有两层元素都消费此 token（sidebarCol + root/quietBars）同位叠加。
	// 浅色壳用主题浅调清亮毛玻璃纱（双层 0.44 合成≈68.6%，对齐 AGY 浅冰青侧栏，与提亮后的主区浑然一体）；
	// 深色壳用主题暗调深色毛玻璃纱（双层 0.50 合成=75% 近实底）。
	"--dsw-specific-sidebar-fill": {
		light: "rgb(var(--dsb-l-rgb) / var(--dsb-a-side-l, 44%))",
		dark: "rgb(var(--dsb-d-rgb) / var(--dsb-a-side-d, 50%))",
	},
});

/** 导入主题的 token 覆盖层：双壳各一套（DSH §5.1 映射 × 上游调色板）。 */
function deriveTokens(colors, baseRgb) {
	const p = derivePalettes(colors ?? {}, baseRgb);
	return {
		"--dsw-alias-label-primary": { light: p.light.fg, dark: p.dark.fg },
		"--dsw-alias-label-secondary": { light: p.light.fgSubtle, dark: p.dark.fgSubtle },
		"--dsw-alias-label-tertiary": { light: p.light.fgSubtlest, dark: p.dark.fgSubtlest },
		"--dsw-alias-border-l1": { light: p.light.border(0.1), dark: p.dark.border(0.16) },
		"--dsw-alias-border-l2": { light: p.light.border(0.16), dark: p.dark.border(0.24) },
		"--dsw-alias-state-business-primary": { light: p.light.brand, dark: p.dark.brand },
		"--dsw-alias-link": { light: p.light.brand, dark: p.dark.brand },
		"--dsw-alias-interactive-bg-hover": { light: p.light.hoverFill, dark: p.dark.hoverFill },
		"--dsw-alias-scrollbar-bg-l1": { light: p.light.scrollbar, dark: p.dark.scrollbar },
		"--dsw-alias-scrollbar-hover-l1": { light: p.light.scrollbarHover, dark: p.dark.scrollbarHover },
	};
}
