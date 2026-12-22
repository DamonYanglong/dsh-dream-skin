/*
 * 00-const.js — 包级常量与构建期注入点。
 * 职责：声明插件身份、画布变量清单、默认参数、服务依赖。
 * 不引用：任何运行时上下文（ctx/form 均不可见）。
 */
const react = require("react");

const PACKAGE_ID = "dsh-dream-skin-gallery";
/** volatile Config 命名空间 = profile 条目 id（ui-settings「Configuration forms」）。 */
const ENTRY_ID = "dsh-dream-skin-gallery";
/** 设置行文案命名空间（ctx.locale.register）。 */
const LOCALE_NS = "dsh-dream-skin-gallery";
/** 骨架样式表（唯一全局样式表，见 skeleton.css 注释）。 */
const SKELETON_CSS = __SKELETON_CSS_PLACEHOLDER__;
/** 内置主题定义（构建期从 themes/<id>/ 生成）。 */
const THEMES = __THEMES_PLACEHOLDER__;
/** 内置背景图 URL（构建期资产管线）。 */
const BG_URL = __BG_URL_PLACEHOLDER__;

/** 骨架 CSS 消费的 html 内联变量（teardown 时逐一清除）。 */
const CANVAS_VARS = ["--dsb-d-rgb", "--dsb-l-rgb", "--dsb-scrim-k", "--dsb-a-base", "--dsb-a-1", "--dsb-a-2", "--dsb-a-3", "--dsb-a-side-d", "--dsb-a-side-l"];

/** Scrim 强度默认系数（0.5.0 收敛为开箱即用高透黄金档，对齐 AGY 82%~85% 壁纸透出率）。 */
const DEFAULT_SCRIM_K = 0.24;
/** 默认材质与侧栏 alpha 阶梯（bg-base 双层外框极薄 0.06，layer 1~3 轻盈分层；明暗侧栏双层叠加均≈66%~69% 通透毛玻璃）。 */
const DEFAULT_ALPHAS = { base: 0.06, 1: 0.16, 2: 0.24, 3: 0.34, "side-l": 0.44, "side-d": 0.42 };

/** Required services: theme runtime, settings forms, locale, slots. */
const inject = ["theme", "configForms", "locale", "slots"];
