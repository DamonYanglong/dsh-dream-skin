#!/usr/bin/env node
/**
 * dsh-dream-skin-gallery · client bundle 冒烟测试（零依赖，v5 契约）
 *
 * stub 层实现「权威文档契约」（slot-catalog.ts 源码 + ui-settings/slots 文档）：
 * - require 白名单仅 react：出现任何其他 external require 直接失败
 *   （practices.md：禁止把 Harness Client 包当模块加载）。
 * - settings.general.item：注册选项 {name,id,order,label}，无 props 物化，
 *   行自绘自管（catalog 原话：owner passes no props at all）。
 * - sidebar.panellist：id 即面板 id，图标收 {size, active} owner props。
 * - main：keyed by 面板 id，无 props 物化（skill-explorer 同款已验证模式）。
 * - configForms.get(entryId) → {getSnapshot,subscribe,set}；locale.register/bind。
 * - react stub：createElement + 按组件隔离的 useState/useEffect，setState 重渲染。
 * 场景：挂载 → 设置行 → 面板图标/页面 → off 完整还原 → 写路径 → dispose 清理。
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import vm from "node:vm";
import assert from "node:assert";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const bundle = readFileSync(join(root, "lib/client.js"), "utf8");

// ---------- stub react（createElement + 按调用序分配的 hooks 槽 + setState 重渲染） ----------
const hookSlots = new Map(); // component -> { idx, cells: [{initialized, value}] }
const renderCounts = new Map(); // component -> 已渲染次数
const effectCleanups = [];
let rendering = null;
const renderTree = (component, props) => {
	rendering = component;
	const slots = hookSlots.get(component) ?? { idx: 0, cells: [] };
	slots.idx = 0;
	hookSlots.set(component, slots);
	try {
		const tree = component(props);
		renderCounts.set(component, (renderCounts.get(component) ?? 0) + 1);
		return tree;
	} finally {
		rendering = null;
	}
};
const rerender = (component) => {
	if (component === rowComponent) rowTree = renderTree(component);
	if (component === pageComponent) pageTree = renderTree(component);
};
let rowComponent = null;
let pageComponent = null;
let rowTree = null;
let pageTree = null;
const reactStub = {
	/** DOM 元素构造节点；函数组件就地求值（hooks 归属该组件）。 */
	createElement(type, props, ...children) {
		if (typeof type === "function") {
			const outer = rendering;
			rendering = type;
			// 嵌套函数组件：每次渲染从第 0 格重新对齐 hooks（与顶层 renderTree 同款）。
			// 不重置的话，上一轮渲染结束时的游标会顺延到下一轮，有状态的嵌套组件
			// （如皮肤市场）每次重渲染都会拿到全新的格子，状态永远对不回去。
			const nested = hookSlots.get(type) ?? { idx: 0, cells: [] };
			nested.idx = 0;
			hookSlots.set(type, nested);
			try {
				return type({ ...props, children: children.length <= 1 ? children[0] : children });
			} finally {
				rendering = outer;
			}
		}
		return { type, props: props ?? {}, children: children.flat() };
	},
	/** 槽位按调用序分配（同组件多次 useState 各占一格，重渲染对齐）。 */
	useState(init) {
		const slots = hookSlots.get(rendering) ?? { idx: 0, cells: [] };
		hookSlots.set(rendering, slots);
		const i = slots.idx++;
		let cell = slots.cells[i];
		if (cell === undefined) {
			cell = { initialized: false, value: undefined };
			slots.cells[i] = cell;
		}
		if (!cell.initialized) {
			cell.value = typeof init === "function" ? init() : init;
			cell.initialized = true;
		}
		const component = rendering;
		return [
			cell.value,
			(next) => {
				cell.value = typeof next === "function" ? next(cell.value) : next;
				if (component) rerender(component);
			},
		];
	},
	/** 与真实语义一致：按 deps 判断——首次挂载执行一次，之后仅在依赖变化时执行；
	 *  不传 deps = 每次渲染后都执行。此前只认「deps 均为 [] ⇒ 仅挂载时」这一特例，
	 *  覆盖不到图库这种靠 [open, sort, query] 变化触发加载的副作用（2026-12-18 升级）。 */
	useEffect(fn, deps) {
		const slots = hookSlots.get(rendering) ?? { idx: 0, cells: [] };
		hookSlots.set(rendering, slots);
		const i = slots.idx++;
		let cell = slots.cells[i];
		if (cell === undefined) {
			cell = { initialized: false, deps: undefined, cleanup: null };
			slots.cells[i] = cell;
		}
		const same = cell.initialized && deps !== undefined && Array.isArray(deps) && Array.isArray(cell.deps)
			&& deps.length === cell.deps.length && deps.every((v, k) => Object.is(v, cell.deps[k]));
		if (!same) {
			cell.cleanup?.();
			cell.cleanup = fn() ?? null;
			cell.deps = deps;
			cell.initialized = true;
		}
	},
	/** useRef：按调用序占一格，跨渲染返回同一对象（55-gallery 的请求序号持有）。 */
	useRef(init) {
		const slots = hookSlots.get(rendering) ?? { idx: 0, cells: [] };
		hookSlots.set(rendering, slots);
		const i = slots.idx++;
		if (slots.cells[i] === undefined) slots.cells[i] = { initialized: true, value: { current: init } };
		return slots.cells[i].value;
	},
};

// require 白名单 = 平台静态表内第三方唯一可依赖项（官方 decoration 模板同款）
const externals = { react: reactStub };

/** MutationObserver stub：记录观察目标，供 dispose 断言。 */
class MutationObserverStub {
	constructor(fn) { this.fn = fn; }
	observe() { MutationObserverStub.instances.push(this); }
	disconnect() { this.disconnected = true; }
}
MutationObserverStub.instances = [];
const MutationObserver = MutationObserverStub;

// ---------- stub DOM ----------
const head = { children: new Set(), appendChild(el) { this.children.add(el); return el; } };
const htmlEl = {
	attrs: new Map(),
	style: {
		map: new Map(),
		setProperty(k, v) { this.map.set(k, v); },
		removeProperty(k) { this.map.delete(k); },
		getPropertyValue(k) { return this.map.get(k) ?? ""; },
	},
	setAttribute(k, v) { this.attrs.set(k, v); },
	removeAttribute(k) { this.attrs.delete(k); },
};
const bodyChildrenStore = new Set();
const bodyEl = {
	attrs: new Map([["data-ds-dark-theme", ""]]),
	hasAttribute(k) { return this.attrs.has(k); },
	appendChild(el) { bodyChildrenStore.add(el); return el; },
	style: {
		map: new Map(),
		setProperty(k, v, prio) { this.map.set(k, v); },
		removeProperty(k) { this.map.delete(k); },
		getPropertyValue(k) { return this.map.get(k) ?? ""; },
	},
};
let styleTag = null;
const canvasById = new Map();
const documentStub = {
	head,
	documentElement: htmlEl,
	body: bodyEl,
	getElementById(id) {
		return id === "dsb-canvas" ? canvasById.get(id) : null;
	},
	createElement(tag) {
		const el = {
			tagName: tag.toUpperCase(),
			dataset: {},
			className: "",
			textContent: "",
			title: "",
			removed: false,
			isConnected: true,
			style: {
				map: new Map(),
				setProperty(k, v, prio) { this.map.set(k, v); },
				removeProperty(k) { this.map.delete(k); },
				getPropertyValue(k) { return this.map.get(k) ?? ""; },
			},
			attrs: new Map(),
			getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
			setAttribute(k, v) { this.attrs.set(k, String(v)); },
			listeners: new Map(),
			addEventListener(type, fn) { this.listeners.set(type, fn); },
			remove() {
				this.removed = true;
				this.isConnected = false;
				if (this === styleTag) head.children.delete(this);
				bodyChildrenStore.delete(this);
				if (this.attrs.has("id")) canvasById.delete(this.attrs.get("id"));
			},
		};
		if (el.tagName === "STYLE") styleTag = el;
		return el;
	},
};

// ---------- run bundle ----------
const loaded = [];
const windowStub = {};
windowStub.innerWidth = 1680;
windowStub.innerHeight = 1050;
const windowStubListeners = new Map();
windowStub.addEventListener = (t, fn) => windowStubListeners.set(t, fn);
windowStub.removeEventListener = (t) => windowStubListeners.delete(t);
const requireStub = (request) => {
	if (!(request in externals)) throw new Error(`unexpected external require: ${request}`);
	return externals[request];
};
requireStub.asset = (ref) => `#asset:${ref}`;

/** Image stub：同步 complete + 自然尺寸，立即触发 onload → layoutCanvas。 */
class ImageStub {
	set src(v) { this._src = v; this.naturalWidth = 2560; this.naturalHeight = 1440; this.complete = true; if (this.onload) this.onload(); }
	get src() { return this._src; }
}
// setTimeout/clearTimeout：detectInterestCenter 的 6s 兜底定时器要用。此前缺失 →
// Promise executor 同步抛 ReferenceError，被 applyTheme 的 catch 静默吞掉才没炸
//（测试桩历史坑）；补上后走桩自身的 no-canvas → 中心点兜底。
const context = { window: windowStub, console, Symbol, JSON, Object, Number, Math, Array, document: documentStub, fetch: fetchStub, Image: ImageStub, MutationObserver: MutationObserverStub, setTimeout, clearTimeout };
/** 同源 fetch stub：list 路由返回鲸鱼娘（源文字色不可直接进暗壳的回归样例）。
 *  colors 逐字取自真实清单 ~/.dsh/dream-skins/<id>/skin.json（2026-12-18 确认）：
 *  text/muted/accent/line 是 hsl() 字符串而非 hex——0.4.0 的 derivePalettes 只认
 *  #rrggbb，解析得 null 后 rgbToHsl(null) 抛 "object null is not iterable"，
 *  导入皮肤上不了妆、面板整块白屏（调用栈 rgbToHsl → derivePalettes → themeDefOf → sync）。 */
const fetchCalls = [];
/** 导入清单桩的可追加部分（场景 10：图库导入成功后，刷新清单应能看到新皮肤）。 */
const extraThemes = [];
/** 图库桩：可分页、可切失败（场景 10 用）。列表接口返回 { items, total }。 */
const galleryStub = { items: [], total: 0, fail: false, calls: [] };
const galleryItem = (n) => ({ id: `ver_${String(n).padStart(3, "0")}`, themeId: `theme_${n}`, name: `皮肤 ${n}`, author: "作者", license: "MIT", downloads: n, thumb: `api/dsh-dream-skin-gallery/gallery-thumb?id=ver_${n}` });
function fetchStub(path, init) {
	fetchCalls.push({ path, init });
	if (typeof path === "string" && path.endsWith("/gallery-import")) {
		const body = JSON.parse(init?.body ?? "{}");
		galleryStub.imports = galleryStub.imports ?? [];
		galleryStub.imports.push(body);
		return Promise.resolve({ ok: true, json: async () => ({ ...(galleryStub.items.find((it) => it.id === body.id) ?? {}) }) });
	}
	if (typeof path === "string" && path.startsWith("api/dsh-dream-skin-gallery/gallery?")) {
		if (galleryStub.fail) return Promise.resolve({ ok: false, status: 502, json: async () => ({ error: "dreamskin 502 Bad Gateway" }) });
		const url = new URL(path, "http://x");
		const offset = Number(url.searchParams.get("offset")) || 0;
		const limit = Number(url.searchParams.get("limit")) || 24;
		galleryStub.calls.push({ offset, limit });
		return Promise.resolve({ ok: true, json: async () => ({ items: galleryStub.items.slice(offset, offset + limit), total: galleryStub.total }) });
	}
	return Promise.resolve({
		ok: true,
		json: async () => ({
			themes: [
				...extraThemes,
				{
					id: "codex-deepseek",
					name: "DeepSeek-鲸鱼娘",
					image: "background.jpg",
					rev: "807018-1700000000000",
					colors: { background: "#cdd7e1", text: "hsl(225.2 6.8% 90.0%)", muted: "hsl(225.2 5.4% 72.0%)", accent: "hsl(27.4 59.8% 62.0%)", line: "hsl(27.4 59.8% 60% / 0.28)" },
				},
				{
					id: "left-focus-skin",
					name: "左构图皮肤",
					fx: 0.25,
					fy: 0.4,
					focusExplicit: true,
					image: "background.jpg",
					rev: "1-2",
					colors: { background: "#061B39", text: "#F2FDFF", muted: "#A9D5E8", accent: "#39E5E0" },
				},
			],
		}),
	});
}
windowStub.__ModuleLoader__ = { load(row) { loaded.push(row); } };
vm.createContext(context);
vm.runInContext(bundle, context, { filename: "lib/client.js" });
assert.equal(loaded.length, 1, "bundle registers exactly one row");
assert.equal(loaded[0].id, "dsh-dream-skin-gallery");

const exports = loaded[0].factory(requireStub);
assert.equal(typeof exports.apply, "function");
assert.deepEqual(exports.inject, ["theme", "configForms", "locale", "slots"]);

// ---------- stub cordis ctx ----------
const effects = [];
let overrideLayer = null;
const formListeners = new Set();
const formWrites = [];
let settingsValue;
/** slot name -> {options, Component}（物化 = 渲染）。 */
const registrations = new Map();
const localeRegistry = new Map();
let currentLocale = "zh";

const ctx = {
	effect(fn) {
		const entry = { fn, cleanup: null };
		effects.push(entry);
		entry.cleanup = fn() ?? null;
		return () => disposeEntry(entry);
	},
	theme: {
		overrideTokens(source, tokens) {
			overrideLayer = { source, tokens, disposed: false };
			return () => {
				overrideLayer.disposed = true;
				overrideLayer = null;
			};
		},
	},
	configForms: {
		get(ns) {
			assert.equal(ns, "dsh-dream-skin-gallery");
			return {
				getSnapshot: () => ({ value: settingsValue }),
				subscribe(fn) {
					formListeners.add(fn);
					return () => formListeners.delete(fn);
				},
				set(field, value) {
					formWrites.push({ field, value });
				},
			};
		},
	},
	locale: {
		register(ns, dicts) {
			localeRegistry.set(ns, dicts);
			return () => localeRegistry.delete(ns);
		},
		bind(ns) {
			return (key) => localeRegistry.get(ns)?.[currentLocale]?.[key] ?? key;
		},
	},
	slots: {
		inject(slotName, register) {
			registrations.set(slotName, register());
		},
		/** 宿主物化 = 渲染组件（settings 行/面板页无 props；图标收 {size,active}）。 */
		register(options, Component) {
			assert.equal(typeof Component, "function", "component must be a function");
			for (const key of Object.keys(options)) {
				assert.ok(
					["name", "id", "order", "label", "key"].includes(key),
					`registration option '${key}' is not in the documented contract`,
				);
			}
			return { options, Component };
		},
	},
};
function disposeEntry(entry) {
	entry.cleanup?.();
	const i = effects.indexOf(entry);
	if (i >= 0) effects.splice(i, 1);
}

/** 从渲染树里找第一个匹配节点。 */
function findNode(node, pred) {
	if (!node || typeof node !== "object") return null;
	if (pred(node)) return node;
	for (const child of node.children ?? []) {
		const hit = findNode(child, pred);
		if (hit) return hit;
	}
	return null;
}
const byClass = (cls) => (n) => n.props.className === cls;
const byTag = (tag) => (n) => n.type === tag;
const allNodes = function* (node) {
	if (!node || typeof node !== "object") return;
	yield node;
	for (const child of node.children ?? []) yield* allNodes(child);
};

const canvasEl = () => [...bodyChildrenStore].find((el) => el.className === "dsb_canvas");
const scrimEl = () => [...bodyChildrenStore].find((el) => el.className === "dsb_scrim");

// ---------- 场景 1：settings 未就绪（mirror value undefined）→ off，不抛 ----------
exports.apply(ctx);
const styleTags = () => (styleTag && !styleTag.removed && styleTag.tagName === "STYLE" ? [styleTag] : []);
assert.equal(styleTags().length, 1, "skeleton style installed");
assert.equal(styleTags()[0].dataset.pluginCss, "dsh-dream-skin-gallery/skeleton");
assert.ok(styleTags()[0].textContent.includes('html[data-dsb-on][data-dsb-theme="gothic-void-crusade"]'), "layer scoping rule baked into skeleton");
assert.ok(styleTags()[0].textContent.includes("rgb(var(--dsb-d-rgb) / var(--dsb-a-base"), "layer colors parameterized by theme base color + alpha var");
assert.equal(htmlEl.attrs.has("data-dsb-on"), false, "off before settings arrive");
assert.equal(overrideLayer, null);
assert.ok(localeRegistry.has("dsh-dream-skin-gallery"), "locale dictionaries registered");
assert.equal(typeof windowStub.__dsb__, "object", "debug handle exposed");

// ---------- 场景 2：三处注册齐全（行 + 侧栏图标 + 主栏页面） ----------
assert.ok(registrations.has("settings.general.item"), "settings row registered");
assert.ok(registrations.has("sidebar.panellist"), "sidebar icon registered");
assert.ok(registrations.has("main"), "main page registered");
const row = registrations.get("settings.general.item");
const icon = registrations.get("sidebar.panellist");
const page = registrations.get("main");
assert.equal(row.options.id, "dream-skin-gallery");
assert.equal(typeof row.options.label, "function", "row label thunk");
assert.equal(row.options.label(), "皮肤");
assert.equal(icon.options.id, "dsh-dream-skin-gallery", "panel id = package id");
assert.equal(typeof icon.options.label, "function");
assert.equal(page.options.key, "dsh-dream-skin-gallery", "main keyed by panel id");

// ---------- 场景 3：设置行无 props 物化渲染 ----------
rowComponent = row.Component;
rowTree = renderTree(rowComponent);
assert.ok(findNode(rowTree, byClass("dsb_settingsRowTitle")).children.includes("皮肤"), "row renders its own title");
const select1 = findNode(rowTree, byTag("select"));
assert.equal(select1.props.value, "off");
assert.deepEqual(select1.children.map((o) => o.children[0]), ["官方默认", "Gothic Void Crusade"]);

// ---------- 场景 4：图标收 {size, active}；页面无 props 渲染主题卡 ----------
const iconTree = renderTree(icon.Component, { size: 20, active: false });
assert.equal(iconTree.type, "svg");
assert.equal(iconTree.props.width, 20);
pageComponent = page.Component;
pageTree = renderTree(pageComponent);
const grids = [...allNodes(pageTree)].filter((n) => n.props.className === "dsb_panelGrid" && Array.isArray(n.children));
assert.equal(grids.length, 1, "built-in grid only while no imports loaded");
const cardsOff = grids[0].children.filter((n) => n.type === "button");
assert.equal(cardsOff.length, 2, "off card + 1 theme card");
const activeClasses = cardsOff.map((c) => String(c.props.className).includes("dsb_cardActive"));
assert.deepEqual(activeClasses, [true, false], "off card is active initially");
const themeCard = cardsOff[1];
assert.ok(themeCard.children[0].props.style.backgroundImage.includes("#asset:"), "theme card thumbnail uses asset URL");
assert.ok([...allNodes(pageTree)].some((n) => n.type === "input" && n.props.type === "file" && "webkitdirectory" in n.props), "folder import input rendered");
assert.ok(
	[...allNodes(pageTree)].some((n) => n.type === "input" && n.props.type === "file" && String(n.props.accept ?? "").includes(".zip")),
	"ZIP import input rendered as the primary entry (v33)",
);

// ---------- 场景 5：表单推送主题 → 画布生效 + 行/页面自订阅重渲染 ----------
settingsValue = { theme: "gothic-void-crusade" };
for (const fn of formListeners) fn();
await new Promise((resolve) => setImmediate(resolve)); // v16: applyTheme 走预解码微任务提交
assert.ok(fetchCalls.some((c) => c.path === "api/dsh-dream-skin-gallery/list"), "panel fetched the imported list");


assert.equal(htmlEl.attrs.get("data-dsb-on"), "", "canvas gate on");
assert.equal(htmlEl.attrs.get("data-dsb-theme"), "gothic-void-crusade", "theme gate for scoped layer rules");
const bodyBgImage = bodyEl.style.map.get("background-image");
assert.ok(bodyBgImage && bodyBgImage.includes("#asset:plugins/dsh-dream-skin-gallery/assets/background-e84cc454728d.jpg"), "body background carries builtin art URL (Codex-parity CSS background layers)");
assert.ok(bodyBgImage.includes("linear-gradient(180deg") && bodyBgImage.includes("linear-gradient(90deg"), "fade + shade scrim gradient layers present (fx=0.76 keeps 90deg)");
assert.equal(bodyEl.style.map.get("background-size"), "100% 100%, 100% 100%, cover", "scrim layers full-bleed, art cover");
assert.equal(bodyEl.style.map.get("background-position"), "50% 50%, 50% 50%, 76% 45%", "explicit author focus (76% 45%) honored over interest-center fallback");
assert.equal(htmlEl.style.map.has("background-color"), false, "no inline html background-color (handled by responsive CSS rule)");
assert.ok(overrideLayer, "override layer registered");
assert.equal(overrideLayer.source, "dsh-dream-skin-gallery");
assert.equal(overrideLayer.tokens["--dsw-alias-label-primary"].dark, "#f3ead7");
assert.equal(overrideLayer.tokens["--dsw-alias-label-primary"].light, "var(--dsw-static-neutral-bluish-1000)");
assert.equal(overrideLayer.tokens["--dsw-alias-bg-layer-1"], undefined, "material tokens NOT in global override (scoped to #root instead)");
assert.equal(overrideLayer.tokens["--dsw-alias-bg-base"], undefined);
assert.equal(htmlEl.style.map.get("--dsb-a-base"), "0.060", "golden preset base alpha 0.060 (two nested full-screen frames stay ~88% clear)");
assert.equal(htmlEl.style.map.get("--dsb-a-side-l"), "0.440", "golden preset light sidebar veil 0.440 (two layers ~68.6% frosted light tint)");
assert.equal(htmlEl.style.map.get("--dsb-a-side-d"), "0.420", "golden preset dark sidebar veil 0.420 (two layers ~66.4% frosted midnight tint)");
assert.equal(htmlEl.style.map.get("--dsb-a-3"), "0.340", "golden preset layer-3 alpha 0.340");
assert.equal(htmlEl.style.map.get("--dsb-scrim-k"), "0.240", "golden preset scrim strength fixed at 0.240");
assert.ok(styleTags()[0].textContent.includes("calc(0.10 * var(--dsb-scrim-k"), "scrim endpoints consume the strength factor");
assert.equal(styleTags()[0].textContent.includes(".dsb_scrim"), false, "orphan .dsb_scrim rules removed");
assert.ok(
	styleTags()[0].textContent.includes("html[data-dsb-on]:has(body[data-ds-dark-theme]) #root {"),
	"generic fallback layer rule covers imported theme ids (dark shell)",
);
assert.ok(
	styleTags()[0].textContent.includes("html[data-dsb-on]:not(:has(body[data-ds-dark-theme])) #root {"),
	"light-shell fallback layer rule exists (v13: system-following shells)",
);
assert.ok(
	styleTags()[0].textContent.includes("rgb(var(--dsb-l-rgb) / var(--dsb-a-base"),
	"light materials use the light scrim base",
);
assert.ok(styleTags()[0].textContent.includes("var(--dsb-a-base"), "generated rule consumes alpha vars");
assert.equal(findNode(rowTree, byTag("select")).props.value, "gothic-void-crusade", "row re-rendered");
assert.ok(
	String(findNode(pageTree, byClass("dsb_panelGrid")).children[1].props.className).includes("dsb_cardActive"),
	"page re-rendered: theme card active",
);
// 幂等：同值不重复注册覆盖层
for (const fn of formListeners) fn();
assert.ok(overrideLayer && !overrideLayer.disposed);

// ---------- 场景 6：行 select / 页面卡片 → 走 configForms 写路径，未知 id 不写 ----------
findNode(rowTree, byTag("select")).props.onChange({ target: { value: "off" } });
findNode(rowTree, byTag("select")).props.onChange({ target: { value: "nope" } });
assert.deepEqual(formWrites, [{ field: "theme", value: "off" }], "row select writes valid ids only");
formWrites.length = 0;
[...allNodes(pageTree)].filter((n) => n.type === "button" && String(n.props.className).includes("dsb_card"))[1].props.onClick();
assert.deepEqual(formWrites, [{ field: "theme", value: "gothic-void-crusade" }], "theme card click writes");
formWrites.length = 0;
windowStub.__dsb__.setTheme("off");
windowStub.__dsb__.setTheme("nope");
assert.deepEqual(formWrites, [{ field: "theme", value: "off" }], "debug handle writes valid ids only");
formWrites.length = 0;

// ---------- 场景 6b：0.5.0 移除透出度滑杆，历史 visibility 配置值被兼容忽略 ----------
settingsValue = { theme: "gothic-void-crusade", visibility: 86, bgPosX: 39 };
for (const fn of formListeners) fn();
rerender(pageComponent);
const sliders = [...allNodes(pageTree)].filter((n) => n.type === "input" && n.props.type === "range");
assert.equal(sliders.length, 0, "no range slider rendered in 0.5.0");
assert.equal(findNode(pageTree, byClass("dsb_current")), null, "current slider section removed");
assert.equal(htmlEl.style.map.get("--dsb-a-base"), "0.060", "legacy visibility value ignored: base alpha stays at golden preset");
assert.equal(htmlEl.style.map.get("--dsb-scrim-k"), "0.240", "legacy visibility value ignored: scrim stays at golden preset");
assert.equal(formWrites.length, 0, "legacy visibility triggers no write");

// ---------- 场景 7：切回 off → 完整还原 ----------
settingsValue = { theme: "off" };
for (const fn of formListeners) fn();
assert.equal(htmlEl.attrs.has("data-dsb-on"), false, "gate removed");
assert.equal(htmlEl.attrs.has("data-dsb-theme"), false, "theme gate removed");
assert.equal(htmlEl.style.map.size, 0, "canvas vars cleared");
assert.equal(overrideLayer, null, "override layer removed");
assert.equal(findNode(rowTree, byTag("select")).props.value, "off", "row back to off");

// ---------- 场景 9a：启动竞态（v13 回归）——导入主题在列表返回前不应用，返回后补 sync 生效 ----------
// 真机事故：重启后持久化的 codex-deepseek 在 boot 时列表未回，sync 静默按 off
// 跳过且列表到位后无人再触发 → 导入主题重启后永远不生效。
settingsValue = { theme: "codex-deepseek", visibility: 100, bgPosX: 39 };
for (const fn of formListeners) fn(); // 列表未回时表单已推送（模拟真实时序）
assert.equal(htmlEl.attrs.has("data-dsb-on"), false, "race window: imported theme NOT applied before list arrives");

// ---------- 场景 9：导入主题双壳适配 + hsl 源色解析（2026-12-18 回归：0.4.0 对 hsl 清单抛 object null is not iterable） ----------
await new Promise((resolve) => setImmediate(resolve)); // flush refreshImported 链
assert.equal(htmlEl.attrs.has("data-dsb-on"), true, "list arrival re-syncs: persisted imported theme now applied");
rerender(pageComponent); // setImportedList 触发的重渲染
const grids2 = [...allNodes(pageTree)].filter((n) => n.props.className === "dsb_panelGrid" && Array.isArray(n.children));
assert.equal(grids2.length, 2, "builtin grid + imported grid");
const importedCards = grids2[1].children.filter((n) => n.type === "button");
assert.equal(importedCards.length, 2, "whale card + left-focus card rendered");
assert.equal(importedCards[0].children[1].children[0], "DeepSeek-鲸鱼娘", "imported card label");
importedCards[0].props.onClick();
assert.deepEqual(formWrites, [{ field: "theme", value: "codex-deepseek" }], "imported card picks via configForms");
formWrites.length = 0;
settingsValue = { theme: "codex-deepseek" };
for (const fn of formListeners) fn();
await new Promise((resolve) => setImmediate(resolve)); // 预解码提交
assert.equal(overrideLayer.source, "dsh-dream-skin-gallery");
const sidebarFill = overrideLayer.tokens["--dsw-specific-sidebar-fill"];
assert.equal(sidebarFill.dark, "rgb(var(--dsb-d-rgb) / var(--dsb-a-side-d, 42%))", "dark-shell sidebar veil: breathable frosted midnight tint symmetric with light shell");
assert.equal(sidebarFill.light, "rgb(var(--dsb-l-rgb) / var(--dsb-a-side-l, 44%))", "light shell uses light-tone frosted veil matching bright canvas");
const labels = overrideLayer.tokens["--dsw-alias-label-primary"];
assert.equal(labels.dark, "hsl(225.2 6.8% 90.0%)", "dark shell passes the hsl source text through as-is (relLum 0.78 >= 0.5; hsl parsed since the 2026-12-18 fix)");
assert.equal(labels.light, "hsl(210.0 5.0% 14.0%)", "light shell: too-bright source text (relLum 0.78 > 0.62) falls back to derived dark ink at 14.0% lightness");
assert.equal(overrideLayer.tokens["--dsw-alias-label-secondary"].dark, "hsl(225.2 5.4% 72.0%)", "hsl muted parses (relLum 0.47 >= 0.45) and passes through the dark shell");
assert.ok(overrideLayer.tokens["--dsw-alias-state-business-primary"].dark.startsWith("hsl(27.4 "), "hsl accent parsed: brand hue from accent (27.4), not the bluish base hue (210)");
assert.equal(htmlEl.style.map.get("--dsb-scrim-k"), "0.240", "scrim strength stays at golden preset 0.240; sidebar readability is the sidebar token job (v15)");
const dRgb = htmlEl.style.map.get("--dsb-d-rgb").split(" ").map(Number);
const lRgb = htmlEl.style.map.get("--dsb-l-rgb").split(" ").map(Number);
assert.ok(dRgb.every((v) => v <= 36), "dark-shell scrim base is deep midnight tone of theme hue (no white wash)");
assert.ok(lRgb.every((v) => v > 200), "light-shell scrim base is near-white of theme hue");
assert.ok(bodyEl.style.map.get("background-image").includes("api/dsh-dream-skin-gallery/asset?id=codex-deepseek&file=background.jpg&v="), "imported asset URL content-versioned for immutable caching");
const objPos = bodyEl.style.map.get("background-position");
assert.equal(objPos, "50% 50%, 50% 50%, 50% 50%", "no explicit focus falls back to interest-center (stub center)");

// ---------- 场景 9b：左构图显式焦点 → 优先于自动检测 + 横向 shade 自动镜像 270deg ----------
settingsValue = { theme: "left-focus-skin" };
for (const fn of formListeners) fn();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(bodyEl.style.map.get("background-position"), "50% 50%, 50% 50%, 25% 40%", "explicit left focus applied without interest-center override");
assert.ok(bodyEl.style.map.get("background-image").includes("linear-gradient(270deg"), "fx < 0.42 mirrors task-shade gradient to 270deg");
// 还原回 codex-deepseek 供后续场景继续使用
settingsValue = { theme: "codex-deepseek" };
for (const fn of formListeners) fn();
await new Promise((resolve) => setImmediate(resolve));

// ---------- 场景 10：面板页签与皮肤市场（2026-12-18 方案 A：我的皮肤 / 皮肤市场分页签）----------
const settle = () => new Promise((resolve) => setImmediate(resolve));
/** 按条件轮询等待（每 5ms 重渲染一次再判断）：多段异步链（导入 → 刷新清单 → 写入 → 出提示）
 *  的微任务步数不好数，固定等几次不靠谱。 */
const until = async (cond, ms = 2000) => {
	const deadline = Date.now() + ms;
	for (;;) {
		rerender(pageComponent);
		if (cond()) return true;
		if (Date.now() > deadline) return false;
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
};
const allButtons = () => [...allNodes(pageTree)].filter((n) => n.type === "button");
const tabButtons = () => allButtons().filter((n) => n.props.role === "tab");
const tabSelected = () => tabButtons().map((n) => n.props["aria-selected"]);
const tabPanesHidden = () => [...allNodes(pageTree)].filter((n) => n.props.role === "tabpanel").map((n) => Boolean(n.props.hidden));
const gCardsNow = () => allButtons().filter((n) => String(n.props.className ?? "").startsWith("dsb_gCard"));
const textButton = (text) => allButtons().find((n) => n.children?.[0] === text);
const progressText = () => [...allNodes(pageTree)].filter((n) => String(n.props.className ?? "").split(" ").includes("dsb_galleryCount")).map((n) => n.children?.[0]).join("|");
const noticeNode = () => findNode(pageTree, byClass("dsb_notice"));
Object.assign(galleryStub, { items: Array.from({ length: 30 }, (_, i) => galleryItem(i + 1)), total: 30, fail: false, calls: [], imports: [] });
rerender(pageComponent);
// 默认页签 = 我的皮肤：无滑杆，市场未加载（进入市场页签才发第一个请求）
assert.deepEqual(tabButtons().map((n) => n.children?.[0]), ["我的皮肤", "皮肤市场"], "two tabs: my skins / skin market");
assert.deepEqual(tabSelected(), [true, false], "my skins tab selected by default");
assert.deepEqual(tabPanesHidden(), [false, true], "market pane is mounted but hidden on the my-skins tab (its state survives tab switches)");
assert.equal(galleryStub.calls.length, 0, "market is lazy: no request until its tab is opened");
// 切到市场 → 首次加载 24 张 + 进度
tabButtons()[1].props.onClick(); rerender(pageComponent);
await settle(); await settle(); rerender(pageComponent);
assert.deepEqual(tabSelected(), [false, true], "market tab selected");
assert.equal(gCardsNow().length, 24, "opening the market tab loads the first page of 24 cards");
assert.deepEqual(galleryStub.calls[0], { offset: 0, limit: 24 }, "first page requested from offset 0");
assert.equal(progressText(), "已显示 24 / 共 30", "progress counter shows loaded vs total");
// 切走再切回：不重新加载，已加载的卡片保留
textButton("加载更多").props.onClick(); await settle(); await settle(); rerender(pageComponent);
assert.equal(gCardsNow().length, 30, "load more appends the next page (30 of 30)");
const requestsBefore = galleryStub.calls.length;
tabButtons()[0].props.onClick(); rerender(pageComponent);
assert.deepEqual(tabPanesHidden(), [false, true], "switching back hides the market pane");
tabButtons()[1].props.onClick(); rerender(pageComponent);
assert.equal(galleryStub.calls.length, requestsBefore, "re-opening the market tab does not reload the list");
assert.equal(gCardsNow().length, 30, "cards loaded earlier are still there");
// 改排序失败 → 清空 + 错误 + 重试；重试成功
galleryStub.fail = true;
[...allNodes(pageTree)].find((n) => n.type === "select" && String(n.props.className ?? "").split(" ").includes("dsb_gallerySort")).props.onChange({ target: { value: "recent" } });
rerender(pageComponent); await settle(); await settle(); rerender(pageComponent);
assert.equal(gCardsNow().length, 0, "changing sort resets the list");
assert.ok(textButton("重试"), "a retry button is offered after a failed load");
galleryStub.fail = false;
textButton("重试").props.onClick(); await settle(); await settle(); rerender(pageComponent);
assert.equal(gCardsNow().length, 24, "retry reloads the first page");
// 点卡片导入并应用 → 清单出现新皮肤、主题写入、给出纯状态提示（无「调整透出度」按钮）
extraThemes.push({ id: "ver_001", versionId: "ver_001", sourceId: "theme_1", name: "皮肤 1", image: "background.jpg", rev: "1-1", colors: { background: "#061B39", text: "#F2FDFF", muted: "#A9D5E8", accent: "#39E5E0" } });
gCardsNow()[0].props.onClick();
// 等到「主题已写入」且「提示已渲染」两个结果都出现为止（盯结果，不盯中间步骤）
assert.ok(await until(() => formWrites.at(-1)?.value === "ver_001" && noticeNode() !== null), "import → refresh list → apply → notice: the chain settles");
assert.equal(galleryStub.imports.at(-1)?.id, "ver_001", "clicking a card posts the import for that skin");
assert.deepEqual(formWrites.at(-1), { field: "theme", value: "ver_001" }, "the imported skin is applied immediately through the settings write path");
assert.equal(noticeNode()?.children?.[0]?.children?.[0], "已导入并应用「皮肤 1」", "a notice confirms the import with the skin name");
assert.equal(textButton("调整透出度"), undefined, "the notice no longer offers an adjust-visibility button");
// 宿主把新值推回表单镜像：卡片显示「使用中」；切走后显示「已导入」；再点同版本卡片不重复下载
settingsValue = { ...settingsValue, theme: "ver_001" };
for (const fn of formListeners) fn();
rerender(pageComponent);
assert.equal(findNode(gCardsNow()[0], byClass("dsb_gBadge dsb_gBadgeActive"))?.children?.[0], "使用中", "active imported card shows active badge");
settingsValue = { ...settingsValue, theme: "off" };
for (const fn of formListeners) fn();
rerender(pageComponent);
assert.equal(findNode(gCardsNow()[0], byClass("dsb_gBadge"))?.children?.[0], "已导入", "inactive imported card shows imported badge");
const importCountBefore = galleryStub.imports.length;
gCardsNow()[0].props.onClick();
rerender(pageComponent);
assert.equal(galleryStub.imports.length, importCountBefore, "clicking already-imported same version skips remote download");
assert.deepEqual(formWrites.at(-1), { field: "theme", value: "ver_001" }, "clicking already-imported card switches directly");
assert.equal(noticeNode()?.children?.[0]?.children?.[0], "已切换至「皮肤 1」", "switching an existing market skin shows switched notice");
findNode(noticeNode(), byClass("dsb_noticeClose"))?.props.onClick();
rerender(pageComponent);
assert.equal(noticeNode(), null, "dismiss button closes the notice");
// 键盘：左右键在页签间切换
let focused = null;
const tablist = findNode(pageTree, (n) => n.props.role === "tablist");
tablist.props.onKeyDown({ key: "ArrowLeft", preventDefault() {}, currentTarget: { querySelector: (sel) => ({ focus: () => { focused = sel; } }) } });
rerender(pageComponent);
assert.deepEqual(tabSelected(), [true, false], "ArrowLeft moves to the my-skins tab");
assert.equal(focused, '[data-tab="mine"]', "focus follows the newly selected tab");
findNode(pageTree, (n) => n.props.role === "tablist").props.onKeyDown({ key: "ArrowRight", preventDefault() {}, currentTarget: { querySelector: (sel) => ({ focus: () => { focused = sel; } }) } });
rerender(pageComponent);
assert.deepEqual(tabSelected(), [false, true], "ArrowRight moves to the market tab");
assert.equal(focused, '[data-tab="market"]', "focus follows the newly selected tab");

// ---------- 场景 8：dispose（HMR/停用）→ 样式表与全局状态全清 ----------
settingsValue = { theme: "gothic-void-crusade" };
for (const fn of formListeners) fn();
await new Promise((resolve) => setImmediate(resolve)); // 预解码提交
assert.ok(overrideLayer && !overrideLayer.disposed);
// v0.4 回归：同会话切主题必须替换覆盖层（此前只首次注册 → 文字/强调色停留在首主题）
assert.equal(overrideLayer.tokens["--dsw-alias-label-primary"].dark, "#f3ead7", "switching theme re-registers the override layer with the new theme's tokens (not the first theme's)");
assert.equal(overrideLayer.tokens["--dsw-alias-label-primary"].light, "var(--dsw-static-neutral-bluish-1000)", "light-shell label follows the newly selected theme too");
assert.ok(!overrideLayer.disposed, "live layer is the new one");
while (effects.length > 0) disposeEntry(effects[effects.length - 1]);
assert.equal(styleTags().length, 0, "style tag removed on dispose");
assert.equal(windowStub.__dsb__, undefined, "debug handle removed on dispose");
assert.equal(htmlEl.attrs.has("data-dsb-on"), false);
assert.equal(htmlEl.style.map.size, 0);
assert.equal(bodyEl.style.map.get("background-image"), undefined, "body background layers cleared on dispose");

console.log("smoke-test: all scenarios passed ✓");
