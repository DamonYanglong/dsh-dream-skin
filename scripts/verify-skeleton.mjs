#!/usr/bin/env node
/**
 * verify-skeleton — 样式表结构守卫（M3-DESIGN J1/J3/M2 + 首条规则锚点）。
 *
 * [V1] 违规输出 `[V1] verify-skeleton: <detail>` 并 exit 1；全绿输出 PASS 行。
 * 守卫对象：src/client/skeleton.css（源）——产物由 build 注入，源即真源。
 * R1（右栏阅读面恢复官方材质）、R2（左栏小字可读性）、R3（面板滚动契约）与上述诸条
 * 同属「规则在位 + 门控正确」的结构判据。
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const cssPath = join(root, "src/client/skeleton.css");
const css = readFileSync(cssPath, "utf8");
const errors = [];
const pass = (msg) => console.log(`  PASS ${msg}`);

// ── J1：注释平衡（v19c 事故：注释文本内的 `*/` 提前终止注释，吞噬首条规则）──
const open = (css.match(/\/\*/g) ?? []).length;
const close = (css.match(/\*\//g) ?? []).length;
if (open !== close) errors.push(`J1 注释不平衡: /* ×${open} vs */ ×${close}（注释文本内出现 */ 会吞规则）`);
else pass(`J1 注释平衡 (${open} 对)`);

// ── J3：逗号列表值中的 var()（v14 事故：Edge 计算期静默失效）──
// 逐声明扫：`prop: a, b, c;` 中任一分量含 var() 且整个值含逗号 → 违规
// （单值 var() 合法；只有「逗号列表 + var」组合才踩 Edge 坑）
for (const m of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)) {
  const [, prop, value] = m;
  // v14 精确范围：多值列表型背景 longhand + var()（渐变函数内逗号与 var 回退逗号均合法）
  if (/^background-(size|position)$/.test(prop) && value.includes("var(")) {
    errors.push(`J3 ${prop} 含 var()（多值列表属性，Edge 计算期静默失效）: ${value.trim().slice(0, 60)}`);
  }
}
if (!errors.some((e) => e.startsWith("J3"))) pass("J3 逗号列表无 var()");

// ── M2：透明守卫与兜底成对（v25 事故：守卫丢失→UI 全被盖）──
const guardOn = /html\[data-dsb-on\]\s+body,\s*\n\s*html\[data-dsb-on\]\s+#root\s*\{\s*\n\s*background-color:\s*transparent\s*!important;/.test(css);
if (!guardOn) errors.push("M2 透明守卫规则缺失（html[data-dsb-on] body/#root → transparent !important）");
else pass("M2 透明守卫在位");

// ── M3：元素形态画布的拖拽区规则（WE #120；当前 body 背景架构下为预防性在位）──
const dragRule = /-webkit-app-region:\s*initial\s*!important/.test(css);
const clientSources = readdirSync(join(root, "src/client")).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(root, "src/client", f), "utf8")).join("");
const usesCanvasElement = /dsb_canvas/.test(css) || /dsb_canvas/.test(clientSources);
if (usesCanvasElement && !dragRule) errors.push("M3 画布元素形态存在但缺 -webkit-app-region: initial !important（拖拽区会被几何挖除）");
else pass(`M3 拖拽区${usesCanvasElement ? "规则在位（元素形态）" : "（body 背景形态，无 hit-test 面）"}`);

// ── 首条规则锚点（v19c：首条规则最容易被注释事故吞噬）──
const firstRule = css.match(/([^{}]+)\{/);
const firstSel = firstRule ? firstRule[1].replace(/\/\*[\s\S]*?\*\//g, "").trim() : "";
const EXPECTED_FIRST = "html[data-dsb-on] body";
if (!firstSel.includes(EXPECTED_FIRST)) errors.push(`首条规则选择器异常: 期望含 "${EXPECTED_FIRST}"，实际 "${firstSel.slice(0, 40)}"`);
else pass(`首条规则锚点 (${EXPECTED_FIRST})`);

// ── R1：右栏阅读面恢复官方材质（明暗双壳对称：浅色壳恢复 bluish-00，深色壳恢复 bluish-950/875/850/800）。──
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const RIGHT_COL = 'div:has(> [data-slot="rightbar"])';
const LIGHT_GATE = "html[data-dsb-on]:not(:has(body[data-ds-dark-theme]))";
const DARK_GATE = "html[data-dsb-on]:has(body[data-ds-dark-theme])";
const OFFICIAL_LIGHT = "var(--dsw-static-neutral-bluish-00)";
const MATERIAL_TOKENS = ["--dsw-alias-bg-base", "--dsw-alias-bg-layer-1", "--dsw-alias-bg-layer-2", "--dsw-alias-bg-layer-3"];
const OFFICIAL_DARK_MAP = [
	["--dsw-alias-bg-base", "var(--dsw-static-neutral-bluish-950)"],
	["--dsw-alias-bg-layer-1", "var(--dsw-static-neutral-bluish-875)"],
	["--dsw-alias-bg-layer-2", "var(--dsw-static-neutral-bluish-850)"],
	["--dsw-alias-bg-layer-3", "var(--dsw-static-neutral-bluish-800)"],
];
const rightRules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
	.filter((m) => m[1].includes('[data-slot="rightbar"]'));
const restoredLight = rightRules.find((m) => m[1].includes(LIGHT_GATE) && MATERIAL_TOKENS.every((t) => new RegExp(`${esc(t)}\\s*:\\s*${esc(OFFICIAL_LIGHT)}`).test(m[2])));
if (!restoredLight) errors.push(`R1 浅色壳右栏官方材质规则缺失：需 ${LIGHT_GATE} ${RIGHT_COL} 内把 ${MATERIAL_TOKENS.join(" / ")} 置为 ${OFFICIAL_LIGHT}`);
const restoredDark = rightRules.find((m) => m[1].includes(DARK_GATE) && OFFICIAL_DARK_MAP.every(([t, want]) => new RegExp(`${esc(t)}\\s*:\\s*${esc(want)}`).test(m[2])));
if (!restoredDark) errors.push(`R1 深色壳右栏官方材质规则缺失：需 ${DARK_GATE} ${RIGHT_COL} 内恢复官方深色材质 token`);
const ungated = rightRules.filter((m) => !m[1].includes(LIGHT_GATE) && !m[1].includes(DARK_GATE));
if (ungated.length > 0) errors.push(`R1 右栏材质规则必须带明/暗壳门控，发现未加门控的选择器: ${ungated[0][1].trim().slice(0, 80)}`);
if (!errors.some((e) => e.startsWith("R1"))) pass("R1 右栏阅读面恢复官方材质（明暗双壳门控 + 四个材质 token）");

// ── R2：左栏小字可读性（2026-12-18 用户反馈：浅色壳下左栏每个会话右侧的时间标签看不清）。
// 浅色壳的左栏是「主题暗调纱」，实测呈中等亮度的灰蓝；按浅底推导的二 / 三级文字是中灰，
// 10px 的时间标签对比度仅 1.1:1。规则在左栏列（槽出口的父元素）上把二 / 三级 / 说明文字
// 改为「主题暗调混白」：暗调即纱的本色，纱越深对比度越高；三档都必须基于
// rgb(var(--dsb-d-rgb))（随皮肤变色，不写死灰），且只许挂在浅色壳门控下——深色壳的
// 文字是浅色、本就清晰，不动。──
const LEFT_COL = 'div:has(> [data-slot="sidebar"])';
const LEFT_TEXT_TOKENS = ["--dsw-alias-label-secondary", "--dsw-alias-label-tertiary", "--dsw-alias-label-caption"];
const leftRules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
	.filter((m) => m[1].includes('[data-slot="sidebar"]') && m[1].includes(":has(>"));
const leftTextRestored = leftRules.find((m) => LEFT_TEXT_TOKENS.every((t) => new RegExp(`${esc(t)}\\s*:\\s*color-mix\\(in srgb,\\s*rgb\\(var\\(--dsb-d-rgb\\)\\)\\s*\\d+%,\\s*white\\)`).test(m[2])));
if (!leftTextRestored) errors.push(`R2 左栏小字可读性规则缺失：需 ${LIGHT_GATE} ${LEFT_COL} 内把 ${LEFT_TEXT_TOKENS.join(" / ")} 置为 color-mix(in srgb, rgb(var(--dsb-d-rgb)) N%, white)`);
const leftUngated = leftRules.filter((m) => !m[1].includes(LIGHT_GATE));
if (leftUngated.length > 0) errors.push(`R2 左栏文字规则必须只在浅色壳生效（深色壳文字为浅色、本就清晰），发现未加浅色壳门控的选择器: ${leftUngated[0][1].trim().slice(0, 80)}`);
if (!errors.some((e) => e.startsWith("R2"))) pass("R2 左栏小字可读性（浅色壳门控 + 三档文字基于主题暗调）");

// ── R3：面板滚动契约与页签结构（2026-12-18：加载远端皮肤后不能向下滚动；同日把面板拆成
// 「我的皮肤 / 皮肤市场」两个页签）。宿主给面板页的容器不提供滚动（中间列是 overflow:hidden），
// 面板必须自己滚动：以视口高为上限、溢出时在面板内滚，滚轮不外泄。取 max-height 而不是
// height：父容器高度不确定时它退化成 none（面板照常展开），不会塌成 0。
// 页签改版后的结构判据：
//   2) 页签栏吸顶在第一级并盖到面板顶边（向上偏移一个上内边距），可见高度用 --dsb-tabs-h
//      定死（第二级停在它的底边）；
//   3) 市场工具栏吸顶在页签之下（top: var(--dsb-tabs-h)），有自己的层叠级别与底色；
//   4) 工具栏里的下拉 / 搜索框 / 按钮等高（--dsb-ctl-h）、工具栏不折行——三种控件三个高度
//      曾让它们「不在一条线上」；
//   5) 未选中的页签面板必须 display: none，否则两个页签的内容同时占位。──
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
const ruleOf = (selector) => rules.find((r) => r.selector === selector)?.body ?? null;
// 模板字符串里的反斜杠要写成两个：单个 \s 在字符串里会退化成普通字母 s（本守卫自己踩过）。
const decl = (body, prop) => new RegExp(`(?:^|;|\\{)\\s*${esc(prop)}\\s*:\\s*([^;]+)`).exec(body ?? "")?.[1]?.trim() ?? null;
const panelBody = ruleOf(".dsb_panel");
for (const [prop, want] of [["max-height", "100%"], ["overflow-y", "auto"], ["overscroll-behavior", "contain"]]) {
	const got = decl(panelBody, prop);
	if (got !== want) errors.push(`R3 .dsb_panel 缺 ${prop}: ${want}（面板自己滚动；宿主容器 overflow:hidden）${got ? `，实际 "${got}"` : ""}`);
}
const tabsBody = ruleOf(".dsb_tabs");
// 吸顶相对滚动容器的「内容盒」定位：top: 0 会停在面板上内边距之下，那一段会漏出内容（实测）。
// 所以页签栏要向上偏移一个内边距并把它计入自身高度；内边距只能有一个来源（--dsb-panel-pad-y）。
if (decl(panelBody, "--dsb-panel-pad-y") === null || decl(panelBody, "padding")?.includes("var(--dsb-panel-pad-y)") !== true) {
	errors.push("R3 .dsb_panel 须定义 --dsb-panel-pad-y 并用它做上下内边距（页签栏靠它盖住吸顶时漏出的那一段）");
}
const tabsTop = decl(tabsBody, "position") === "sticky" ? decl(tabsBody, "top") : null;
if (tabsTop !== "calc(-1 * var(--dsb-panel-pad-y))" || !decl(tabsBody, "height")?.includes("var(--dsb-tabs-h)")) {
	errors.push("R3 .dsb_tabs 须为第一级吸顶并盖到面板顶边：position: sticky + top: calc(-1 * var(--dsb-panel-pad-y)) + height 含 var(--dsb-tabs-h)");
}
const controlsBody = ruleOf(".dsb_galleryControls");
if (decl(controlsBody, "position") !== "sticky" || decl(controlsBody, "top") !== "var(--dsb-tabs-h)" || decl(controlsBody, "z-index") === null || decl(controlsBody, "background") === null) {
	errors.push("R3 .dsb_galleryControls 须吸顶在页签之下：position: sticky + top: var(--dsb-tabs-h) + z-index + background");
}
if (decl(controlsBody, "flex-wrap") !== "nowrap") errors.push("R3 .dsb_galleryControls 须 flex-wrap: nowrap（控件本身不折行；窄宽度下让搜索框收缩）");
const sameHeightRules = rules.filter((r) => r.selector.includes(".dsb_galleryControls") && decl(r.body, "height") === "var(--dsb-ctl-h)");
const covered = (fragment) => sameHeightRules.some((r) => r.selector.includes(fragment));
for (const fragment of [".dsb_gallerySort", 'input[type="search"]', ".dsb_importButton"]) {
	if (!covered(fragment)) errors.push(`R3 工具栏控件未统一高度：没有规则给 ${fragment} 声明 height: var(--dsb-ctl-h)`);
}
if (decl(ruleOf(".dsb_tabpane[hidden]"), "display") !== "none") errors.push("R3 缺 .dsb_tabpane[hidden] { display: none }（未选中的页签面板必须隐藏）");
if (!errors.some((e) => e.startsWith("R3"))) pass("R3 面板滚动契约 + 页签结构（自滚动、两级吸顶、工具栏等高不折行、未选页签隐藏）");

// ── R4：会话页头部的可读性（浅色壳；2026-12-21 用户反馈：亮色外观下顶部「对话 / 上下文 / 编队」
// 不清晰）。实测任何皮肤下页签文字都直接压在「背景图 + 薄纱」上，底色亮度约 0.4——最糟的中间调，
// 选中页签的对比度只有 1.2–2.0:1（小字要求 4.5:1）。判据：
//   1) 浅色壳门控下，会话页头部（槽出口 [data-slot="conversation.header"] 的直接子 header）有
//      承托面：非透明底色 + backdrop-filter，把花哨的图平均成稳定的浅底；
//   2) 该头部里的页签文字用 color-mix 把主色（选中）/ 三级文字色（未选中）混入一级文字色——
//      混出来的颜色够不够深，由 verify-color 的数值守卫按最坏情况把关；
//   3) 同锚点的规则都必须带浅色壳门控（深色壳的文字是浅色、本就清晰，不动）。──
const HEADER_ANCHOR = '[data-phase="active"] [data-slot="conversation.header"] > header';
const headerRules = rules.filter((r) => r.selector.includes('[data-slot="conversation.header"] > header'));
const headerSurface = headerRules.find((r) => r.selector === `${LIGHT_GATE} ${HEADER_ANCHOR}`);
if (!headerSurface) errors.push(`R4 会话页头部承托面缺失：需 ${LIGHT_GATE} ${HEADER_ANCHOR}`);
else {
	const bg = decl(headerSurface.body, "background");
	if (bg === null || /^(transparent|rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))$/.test(bg) || !bg.includes("var(--dsb-l-rgb)")) {
		errors.push("R4 浅色壳会话页头部承托面须使用与左栏同源的 rgb(var(--dsb-l-rgb) / alpha) 非透明底色");
	}
	if (!decl(headerSurface.body, "backdrop-filter")?.includes("blur")) errors.push("R4 会话页头部承托面须带 backdrop-filter: blur（把背景图平均掉）");
}
for (const [state, token] of [["true", "--dsw-alias-state-business-primary"], ["false", "--dsw-alias-label-tertiary"]]) {
	const hit = headerRules.find((r) => r.selector.startsWith(`${LIGHT_GATE} ${HEADER_ANCHOR} `) && r.selector.includes(`[aria-selected="${state}"]`));
	const color = hit ? decl(hit.body, "color") : null;
	if (!color || !color.startsWith("color-mix(in srgb") || !color.includes(`var(${token})`) || !color.includes("var(--dsw-alias-label-primary)")) {
		errors.push(`R4 页签文字（aria-selected=${state}）须为 color-mix(in srgb, var(${token}) N%, var(--dsw-alias-label-primary))`);
	}
}
const darkHeaderSurface = headerRules.find((r) => r.selector === `${DARK_GATE} ${HEADER_ANCHOR}`);
if (!darkHeaderSurface) errors.push(`R4 深色壳会话页头部承托面缺失：需 ${DARK_GATE} ${HEADER_ANCHOR}`);
else {
	const bg = decl(darkHeaderSurface.body, "background");
	if (bg === null || /^(transparent|rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))$/.test(bg)) errors.push("R4 深色壳会话页头部承托面须有非透明底色");
	if (!decl(darkHeaderSurface.body, "backdrop-filter")?.includes("blur")) errors.push("R4 深色壳会话页头部承托面须带 backdrop-filter: blur");
}
const ungatedHeader = headerRules.filter((r) => (!r.selector.startsWith(LIGHT_GATE) && !r.selector.startsWith(DARK_GATE)) || !r.selector.includes('[data-phase="active"]'));
if (ungatedHeader.length > 0) errors.push(`R4 会话页头部规则必须同时带明/暗壳与 [data-phase="active"] 门控（防止误刷首页空态）：${ungatedHeader.map((r) => r.selector).join(" | ").slice(0, 160)}`);
if (!errors.some((e) => e.startsWith("R4"))) pass("R4 会话页头部可读性（仅激活会话态生效 + 浅壳与左栏同源浅调毛玻璃 + 深壳暗调毛玻璃）");

// ── R5：插件管理与插件市场恢复官方不透明材质（2026-12-22 用户反馈：插件市场任务浮层与吸顶栏穿透下方实白卡片叠字）。
// 槽出口 [data-slot="main"] 为 display: contents，主栏盒元素为其父 div；明暗双壳均须恢复四个材质 token
// 为官方原值并声明实底 background-color: var(--dsw-alias-bg-base)。──
const MARKET_CONTAINERS = [
	'div:has(> [data-slot="main"][data-plugin="@deepseek-ai/dsh-client-ui-plugin-manager"])',
	'div:has(> [data-slot="main"][data-plugin="dshmarket"])',
];
for (const anchor of MARKET_CONTAINERS) {
	const lightHit = rules.find((r) => r.selector.split(",").map((s) => s.trim()).includes(`${LIGHT_GATE} ${anchor}`));
	if (!lightHit || !MATERIAL_TOKENS.every((t) => decl(lightHit.body, t) === OFFICIAL_LIGHT) || decl(lightHit.body, "background-color") !== "var(--dsw-alias-bg-base)") {
		errors.push(`R5 浅色壳插件市场实底规则缺失或不完整：${LIGHT_GATE} ${anchor}`);
	}
	const darkHit = rules.find((r) => r.selector.split(",").map((s) => s.trim()).includes(`${DARK_GATE} ${anchor}`));
	if (!darkHit || !OFFICIAL_DARK_MAP.every(([t, want]) => decl(darkHit.body, t) === want) || decl(darkHit.body, "background-color") !== "var(--dsw-alias-bg-base)") {
		errors.push(`R5 深色壳插件市场实底规则缺失或不完整：${DARK_GATE} ${anchor}`);
	}
}
if (!errors.some((e) => e.startsWith("R5"))) pass("R5 插件管理与插件市场恢复官方不透明材质（明暗双壳四个材质 token + 主栏实底）");

// ── R6：首页看图 vs 会话阅读双态 Scrim（明暗双壳进入激活会话 [data-phase="active"] 时均须有会话态变量覆盖）。──
for (const [label, gate] of [["浅色壳", LIGHT_GATE], ["深色壳", DARK_GATE]]) {
	const convRule = ruleOf(`${gate}:has([data-phase="active"])`);
	if (!convRule || decl(convRule, "--dsb-shade-1") === null || decl(convRule, "--dsb-fade-3") === null) {
		errors.push(`R6 ${label}会话双态 Scrim 缺失：需 ${gate}:has([data-phase="active"]) 覆盖 --dsb-shade-* / --dsb-fade-*`);
	}
}
if (!errors.some((e) => e.startsWith("R6"))) pass("R6 首页高透 vs 会话阅读双态 Scrim（明暗双壳 :has([data-phase=\"active\"]) 在位）");

if (errors.length > 0) {
  for (const e of errors) console.error(`[V1] verify-skeleton: ${e}`);
  process.exit(1);
}
console.log("verify-skeleton: OK");
