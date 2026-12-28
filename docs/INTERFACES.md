# 依赖的宿主接口清单（dsh-dream-skin-gallery）

> 本插件依赖 DeepSeek Harness（DSH）的下列名字：DOM 判据与结构锚点、主题 token、设置通道、槽。
> **这些名字不是官方对所有第三方插件承诺稳定的契约。** DSH 升级后应按本表逐项核对，再发版。
>
> 核对基线（2026-12-18）：插件侧 = 分支 `fix/0.4.1-skin-colors-right-sidebar` 的工作区；宿主侧 = 本机已安装的
> `@deepseek-ai/dsh` 0.3.0-rc.4（只读核对其包内源码与文档）。
> 复核记录（2026-12-28）：宿主 `@deepseek-ai/dsh` 0.4.0-rc.1。下表全部条目在包内源码里仍在、名字未变
> （`webServer.register` 在 dsh-host-webserver；`theme.overrideTokens` 在 dsh-client-ui-theme，且运行器守卫要求
> 传两个参数 `(source, tokens)`；`configForms`、`settings.general.item` 在 dsh-client-ui-settings-general；
> `locale` 在 dsh-client-locale；`main` / `sidebar.panellist` / `rightbar` 槽在 dsh-client-ui-layout 与
> dsh-client-ui-sidebar；`data-slot` / `data-plugin` 由 dsh-client-ui-renderer 输出；`data-phase`、
> `conversation.header` 在 dsh-client-ui-conversation；`data-ds-dark-theme` 在 dsh-client-ui-theme）。
> 升级指南 v0.3.0-rc.4 → v0.4.0-alpha.3 四段逐条对照，无涉及本表的条目。隔离 profile 真机：启动无 skipping，
> 宿主路由 200，皮肤与面板正常。
> 「使用位置」只写到文件和函数 / 规则名，不写行号。「失效时的表现」是按代码路径的推断，未逐项实测。
> 标「待核对」的条目是本次没能确认的。

## 1. DOM 判据与结构锚点

| 接口 | 用途 | 使用位置 | 失效时的表现 |
|---|---|---|---|
| `body[data-ds-dark-theme]` | 明暗壳判据：属性存在 = 深色壳。由 ui-theme 的启动脚本设置、ui-layout 的主题呈现器维护 | CSS：`src/client/skeleton.css`（暗/浅壳响应式 `html` 兜底色、暗/浅壳 scrim 端点、右栏材质恢复与左栏小字规则的浅色壳门控、会话页头部 R4、代码块与行内代码稳底规则） | 规则恒走同一分支：另一壳的 scrim 端点与 `html` 兜底色不生效；右栏「恢复官方浅色材质」在深色壳里也会生效 |
| `#root` | 材质半透明化的作用域。应用本体在 `#root` 内；设置面板、菜单等浮层在 `#root` 外，因而保持官方不透明材质。`#root` 元素本身由宿主页面创建（创建处本次未定位，待核对） | CSS：`src/client/skeleton.css` 的透明守卫（`html[data-dsb-on] #root`）。材质规则由 `scripts/build.mjs` 在构建期生成并追加在 skeleton 末尾：内置主题为 `html[data-dsb-on][data-dsb-theme="<id>"] #root`，导入主题为通用的 `html[data-dsb-on] #root` 兜底 | 官方白底盖住背景图（守卫失配），或半透明材质扩散到设置面板 / 浮层（作用域判据失配） |
| `[data-phase="active"]` | 会话视图激活态判据（ui-conversation 根元素属性：首页欢迎空态为 `hero`，进入对话会话为 `active`；实测首页空态也预挂了空的 `[data-conversation-scroll]`，故双态必须看 `data-phase`） | CSS：`src/client/skeleton.css` 的首页高透 vs 会话阅读双态 Scrim（R6）及会话顶栏毛玻璃门控（R4） | 首页空态退化出多余顶栏条，或会话页退化回首页轻透 Scrim |
| `[data-conversation-scroll]` | 对话页滚动容器标记 | 仅 `scripts/shot.mjs` 的页面探针使用；插件运行时已改用 `[data-phase="active"]` | `shot.mjs` 探针的 `conversation` 恒为 false |
| `[data-slot="<key>"]` | 宿主渲染器为具名槽输出的锚点元素：`data-slot` 标记槽的位置，`data-plugin` 标出内容提供方 | 本插件只用它的具体实例（下面各行） | 下面各行的锚点全部失配 |
| `[data-slot="sidebar"]` | 左栏槽位锚点 | CSS：`src/client/skeleton.css` 的侧栏毛玻璃规则 `[data-slot="sidebar"] > div:first-child` | 侧栏毛玻璃不生效 |
| `main` 槽所在的面板容器（不提供滚动） | 皮肤面板挂在 `main` 槽里；宿主不替面板页滚动（中间列 `overflow: hidden`），所以面板必须自己限高、自己滚动 | CSS：`src/client/skeleton.css` 的 `.dsb_panel`（滚动容器）、`.dsb_tabs` 与 `.dsb_galleryControls`（两级吸顶）；守卫：`scripts/verify-skeleton.mjs` 的 R3 | 若宿主日后改为给面板页提供滚动容器，面板会出现双滚动条（可滚动但多一条），届时应改为复用宿主容器 |
| `[data-phase="active"] [data-slot="conversation.header"] > header` | 激活会话态的会话页头部（标题行 + 页签行）。首页空态（`data-phase="hero"`）保持官方透明无底边，激活会话态明暗双壳赋予与侧栏同源的主题浅调/暗调毛玻璃承托面 | CSS：`src/client/skeleton.css` 的 R4 段；守卫：`scripts/verify-skeleton.mjs` R4 + `scripts/verify-color.mjs` V9 | 宿主若改名，规则失效，需以实测为准 |
| `div:has(> [data-slot="sidebar"])` | 左栏整列锚点（槽出口的父元素）。0.4.1 的左栏小字可读性规则（R2）在它上面重设二级 / 三级 / 说明文字 token | CSS：`src/client/skeleton.css` 的左栏小字可读性规则；守卫：`scripts/verify-skeleton.mjs` 的 R2 | 浅色壳下左栏的时间标签等小字对比度下降 |
| `div:has(> [data-slot="rightbar"])` | 右栏整列锚点：明暗双壳在右栏列上把四个材质 token 恢复为官方原值（浅壳 `bluish-00`、深壳 `bluish-950/875/850/800`） | CSS：`src/client/skeleton.css` 的右栏材质恢复规则；守卫：`scripts/verify-skeleton.mjs` 的 R1 | 右栏内容重新垫在背景图上看不清。R1 只检查规则文本在场，查不出宿主改了锚点 |
| `div:has(> [data-slot="main"][data-plugin="@deepseek-ai/dsh-client-ui-plugin-manager"])`、`div:has(> [data-slot="main"][data-plugin="dshmarket"])`、`[data-plugin="dshmarket"]` | 插件管理与插件市场主栏容器（0.5.0 新增）：槽出口 `[data-slot="main"]` 为 `display: contents`，在其父 `div` 与 `dshmarket` 挂载点上将明暗双壳四个材质 token 与主栏 `background-color` 恢复为官方不透明原值，防止任务下拉浮层与吸顶栏穿透下方卡片 | CSS：`src/client/skeleton.css` 的插件市场实底规则；守卫：`scripts/verify-skeleton.mjs` 的 R5 | 插件市场的任务浮层、吸顶搜索栏重新变半透明并与下方实心卡片叠字 |
| `[data-sidebar-right-panel]` | 宿主右侧栏面板元素的标记（ui-sidebar-right 的面板节点）。**仅排查与端到端测试脚本用它定位面板**，插件代码不依赖 | 无（仓库内未引用，2026-12-18 检索） | 无 |

## 2. 主题 token

官方值定义在 ui-theme 包的 `src/styles/design-platform.css`：浅色一组在 `body` 块，深色一组在
`body[data-ds-dark-theme]` 块。

| 接口 | 用途 | 使用位置 | 失效时的表现 |
|---|---|---|---|
| `--dsw-alias-bg-base`、`--dsw-alias-bg-layer-1`、`--dsw-alias-bg-layer-2`、`--dsw-alias-bg-layer-3` | 材质 token（应用底色与各级凸起表面的底色）。皮肤在 `#root` 内把它们改成半透明主题色，让背景图透出 | 改写：`scripts/build.mjs` 生成的 `#root` 作用域规则——内置主题取自 `themes/<id>/dsw.json` 的 bg-* 条目，导入主题走通用兜底规则；透明度由 `src/client/40-engine.js` 的 `applyAlphas` 经 `--dsb-a-*` 变量写入 0.5.0 黄金预设（`0.06/0.16/0.24/0.34`）。恢复：`src/client/skeleton.css` 的右栏规则（仅浅色壳）与插件市场规则（明暗双壳）。消费：`skeleton.css` 中面板卡片等自绘样式 | 背景图透不出（材质仍不透明），或设置面板一并透明；token 改名后右栏/插件市场恢复规则静默失配 |
| `--dsw-static-neutral-bluish-00` | 官方浅色壳材质的原值（纯白）。右栏规则用它恢复 | `src/client/skeleton.css` 的右栏规则 | 右栏上的材质声明成为无效值，回到继承 `#root` 的半透明材质，即修复前的症状 |
| `--dsw-specific-sidebar-fill` | 官方 token「Sidebar column and title-row background」。皮肤用它给左栏铺主题色纱（明暗各一值） | 覆盖：`src/client/20-color.js` 的 `withSidebarFill`；纱的透明度由 `src/client/40-engine.js` 的 `applyAlphas` 写入 `--dsb-a-side-l` / `--dsb-a-side-d` | 左栏回到官方底色，主题色纱消失；左栏文字在亮图下的可读性变差 |
| `--dsw-alias-label-primary`、`--dsw-alias-label-secondary`、`--dsw-alias-label-tertiary` | 文字色 token。导入主题按调色板重绑；面板与设置行的自绘样式也消费它们 | 重绑：`src/client/20-color.js` 的 `deriveTokens`（导入主题）；内置主题的值在 `themes/<id>/dsw.json`，构建期注入。消费：`src/client/skeleton.css`（面板、设置行、卡片等） | 皮肤下的文字不再跟随主题；自绘面板的文字对比度随壳变差 |

## 3. 设置通道

`theme` 是活跃 volatile Config，`visibility` 与 `bgPosX` 仅保留在 schema 中兼容历史持久化值（运行时忽略）。读写全部经宿主的设置通道；插件自己不读写 profile 文件。
设置命名空间 = profile 条目 id = `dsh-dream-skin-gallery`。

| 接口 | 用途 | 使用位置 | 失效时的表现 |
|---|---|---|---|
| `ctx.configForms.get(ns)` | 取得本插件命名空间的表单：`getSnapshot()` 读值、`subscribe()` 监听、`set()` 写单个字段 | `src/client/00-const.js`（`ENTRY_ID`）；`src/client/90-apply.js`（取表单、订阅后驱动 `engine.sync`、调试句柄 `setTheme`）；`src/client/40-engine.js`（读 `theme`）；`src/client/50-components.js`（`form.set`） | 快照停在 `unavailable`：`theme` 读作 `off`，皮肤不生效；写入被拒 |
| `settings/describe`（Host Remote） | 返回宿主当前所有**活跃**插件条目的命名空间视图：`ns`、`schema`、`value`、`base`、`user`、`revision` 等。`configForms` 的数据由它派生；本插件不直接调用 | 宿主包 `@deepseek-ai/dsh-client-ui-settings`（设置镜像） | 本插件的命名空间不在返回清单里 → 表单 `unavailable`、修订号为 `undefined`（见 [TROUBLESHOOTING](TROUBLESHOOTING.md) §2） |
| `settings/mutate`（Host Remote） | 提交写入，返回写后的命名空间视图。`configForms` 的 `set()` 最终调用它 | 同上（表单控制器）；本插件经 `form.set()` 间接触发 | 宿主拒绝时 `set()` 返回 `false`。本插件的调用处不检查返回值，用户看不到提示 |

**`expectedRevision` 的含义**（依据已安装 DSH 0.3.0-rc.4 的包内源码，2026-12-18 核对）：

- `settings/describe` 给每个命名空间带一个 `revision`：该条目配置的单调修订号。
- 写入时把它作为 `expectedRevision` 带回。宿主提交前会重新读取一遍，发现当前修订号与期望不一致，就以
  `settings/conflict` 拒绝——防止拿着旧数据的编辑器覆盖别人刚写入的值。
- `expectedRevision` 省略时，宿主不做修订号比对（无条件写入）。但它绕不过另一条检查：写入目标必须是此刻仍在
  describe 清单里的活跃条目，否则以 `settings/rejected` 拒绝。
- 客户端表单每次写入带的修订号，取自最近一次 describe（或上一次写入的应答）。命名空间不在清单里时拿不到修订号，
  这时即使发出写入，也会因上一条被拒。

## 4. 槽（`ctx.slots.inject` + `ctx.slots.register`）

三个槽都在 `src/client/90-apply.js` 注册，包在同一个 `try/catch` 里；注册失败记入 `<html data-dsb-error>`
（阶段名 `slots`），面板入口与设置行都不会出现。

| 接口 | 用途 | 使用位置 | 失效时的表现 |
|---|---|---|---|
| `sidebar.panellist` | 左栏面板图标列表（root 作用域）。本插件用与 `main` 槽相同的 key 注册图标，点击即进入皮肤面板 | `src/client/90-apply.js`（id = 包名，`order: 40`，组件 `SkinPanelIcon`） | 左栏没有「皮肤」入口 |
| `main` | 主区的 keyed 槽：皮肤面板整页 | `src/client/90-apply.js`（key = 包名，组件 `SkinPanelPage`） | 没有面板页；组件渲染抛错时宿主日志出现 `slot entry crashed in 'main'`，主区域白屏（见 TROUBLESHOOTING §1） |
| `settings.general.item` | 「设置 → 通用」里的增量设置行（root 作用域） | `src/client/90-apply.js`（id `dream-skin-gallery`，`order: 13`，组件 `SkinRow`） | 设置页没有皮肤下拉行 |

## 5. 其它宿主能力

| 接口 | 用途 | 使用位置 | 失效时的表现 |
|---|---|---|---|
| `ctx.theme.overrideTokens(source, tokens)` | 注册主题 token 覆盖层：每个 token 给 `{ light, dark }` 两个值；同一 `source` 再次调用即整体替换；返回撤销函数 | `src/client/40-engine.js`（`applyTheme` 每次切换都重注册；`removeOverride` 在切换与卸载时撤销） | 文字、强调色、侧栏色纱不再随主题变化，或切换主题后残留上一个主题的值 |
| `ctx.locale.register` / `ctx.locale.bind` | 注册文案词典、取翻译函数 | `src/client/90-apply.js`；词典在 `src/client/10-locale.js` | 面板与设置行的文案缺失 |
| `ctx.effect` | 资源生命周期：样式表、表单订阅、卸载清理 | `src/client/90-apply.js` | 禁用插件或热更新后，样式表与画布变量残留 |
| cordis 服务声明 `inject = ["theme", "configForms", "locale", "slots"]` | 声明客户端模块依赖的宿主服务 | `src/client/00-const.js`（声明）；`src/client/90-apply.js`（`exports.inject`） | 四个服务在 0.3.0-rc.4 与 0.4.0-rc.1 都在；宿主缺任一服务时的加载行为未核对（待核对） |
| `require("react")`（浏览器模块表） | 面板组件使用的 React，由宿主提供，不随插件打包 | `src/client/00-const.js` | 客户端模块加载失败 |
| `ctx.webServer.register({ kind: "exact", path, handler })`（宿主半侧） | 注册 `/api/dsh-dream-skin-gallery/*` 本机路由（皮肤列表、资产、导入、删除、市场代理） | `src/node/index.js` 的 `apply`；路由表见 [ROUTE-INDEX.md](ROUTE-INDEX.md) | 面板拉不到皮肤列表与图片（`data-dsb-error` 记为 `import-list`） |

表中所有名字都是 DSH 当前版本（首次核对 0.3.0-rc.4，2026-12-28 在 0.4.0-rc.1 复核）的实现细节：`[data-slot]`、`body[data-ds-dark-theme]`、各 token 名
出自官方 UI 包的样式与渲染器，设置通道与槽出自官方包的源码与文档，没有一份写明对第三方插件长期稳定。DSH 升级后，
上表的每一行都可能静默失配——多数失配不报错，只是不生效或走错分支。

## 6. 升级 DSH 后怎么核对

0. **兼容声明**：`package.json` 的 `engines.dsh` 只限下界，理论上不需要随版本改动；在 DSH 会话里跑 `npm run verify`，
   `verify-package` 的 J7 会核对本机正在运行的 DSH 版本在范围内。被拒时的表现与处理见
   [TROUBLESHOOTING.md](TROUBLESHOOTING.md) §10。
1. **DOM 判据与锚点**：在真实页面里逐个确认选择器能匹配到元素（开发者工具，或 `scripts/shot.mjs --eval`）。
   槽的 key 可在宿主文档 `docs/subsystems/slots.md` 与各 UI 包的 README 里查。
2. **token**：在 ui-theme 包的 `src/styles/design-platform.css` 与 `src/client/index.ts` 的 token 登记表里确认
   名字仍在；覆盖层要求明暗两值同时提供。
3. **槽**：`cordis_inspect` 可用时用 `Slots.listSubTree`，否则查对应 UI 包 README，确认槽名与注册选项未变。
4. **设置通道**：以宿主包 `@deepseek-ai/dsh-settings`、`@deepseek-ai/dsh-api-settings-controller`、
   `@deepseek-ai/dsh-client-ui-settings` 的源码为准，重点看 describe 的返回结构与 `expectedRevision` 语义。
5. 核对后更新文首的「核对基线」。
