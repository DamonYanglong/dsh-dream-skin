# Changelog

## 0.5.1（2026-12-28）
- **修复：DSH 升级到 0.4.0 后插件被判「不兼容」（`incompatible-version`），皮肤整体不生效。** 0.4.0–0.5.0 的
  `engines.dsh` 是 `^0.3.0-rc.2`（上界 `<0.4.0`），DSH 升到 0.4.0-rc.1 后被拒。改为只限下界 `>=0.3.0-rc.2`：DSH
  判定范围用 semver 的 `includePrerelease` 选项，此规则下只限下界会接受之后所有版本（含预发布版），以后 DSH 升级
  无需重新发版。对 0.4.0-rc.1 逐项核对：插件依赖的宿主面（`webServer.register`、`theme.overrideTokens`、
  `configForms`、`locale`、`slots`、三个槽名、DOM 锚点）全部仍在，升级指南四段（v0.3.0-rc.4 → v0.4.0-alpha.3）
  无涉及。隔离 profile 实测：启动无 skipping，宿主路由 200，多皮肤头部可读性全部达标。
  - 代价：宿主若真的破坏兼容，不会再被干净拒绝——升级 DSH 后按 `docs/TROUBLESHOOTING.md` §10 自检。
  - 守卫：`verify-package` 新增 `J7`——自带的迷你范围求值器 `scripts/semver-lite.mjs` 先对 DSH 内置 semver 7.8.6
    生成的标准答案表自检，再对 `engines.dsh` 跑策略表，最后核对本机正在运行的 DSH 版本。

## 0.5.0（2026-12-22）
- **精简：移除「背景透出度」滑杆，回归开箱即用的高透黄金预设与明暗对称体验。** 移除「我的皮肤」页签底部的 `.dsb_current` / 滑杆区块及市场导入浮条上的「调整透出度」按钮；默认材质阶梯拆分为 `0.06 / 0.16 / 0.24 / 0.34`，浅色壳 `baseTone` 提亮至 `L=97%` 去灰、深色壳 `baseTone` 微提色相至午夜暗调（`L=6.8%, sat×0.75`）；明暗侧栏对称采用通透毛玻璃纱（浅壳 `0.44` 双层≈69%、暗壳 `0.42` 双层≈66%）；Scrim 以 `[data-phase="active"]` 精准区分**首页全透看图态**与**会话阅读局部托字双态**；会话页头部仅在激活会话态显示，且浅色壳顶栏改用与左边栏同源的 `rgb(var(--dsb-l-rgb) / 0.70)` 毛玻璃消除色温割裂、深色壳对称补齐暗调毛玻璃（`R4`），首页空态恢复官方透明通顶；右栏双壳对称恢复官方实底（`R1`）。`Config` schema 保留 `visibility` 字段（与 `bgPosX` 同级）并忽略其值，兼容历史 `cordis.patch.yml`。
- **修复：作者标定焦点 `fx / fy` 被 `detectInterestCenter` 无条件覆盖的死代码缺陷。** 当源清单显式给出合法数值时落盘 `focusExplicit: true` 并直接跳过 96×96 Canvas 扫描；无显式焦点时落盘 `fx: null, fy: null, focusExplicit: false` 并回退自动检测；兼容旧 `skin.json`（无 `focusExplicit` 字段时，非默认 `(0.5, 0.5)` 视为显式焦点）。
- **修复：在线切换 DSH 明/暗外观时 `html` 兜底色不跟随，并清理孤儿 `.dsb_scrim` 与 `--dsb-hero-1..3`。** 移除 `applyTheme` 对 `html` 的内联 `background-color` 写入，改用 `skeleton.css` 中基于 `:has(body[data-ds-dark-theme])` 的响应式兜底规则。
- **修复：`/list` 路由整图读盘 I/O 放大。** `indexBuiltins()` 与 `listSkins()` 改用单次 `stat(imagePath)` 的 `st.size` 与 `st.mtimeMs` 生成版本号 `rev`。
- **体验：浅色壳 `brand` / `--dsw-alias-link` 按 WCAG 相对亮度封顶（`≤ 0.045`）。** 避免青/绿/黄色相（绿色权重占 71.5%）在半透明浅底发虚。
- **体验：代码块与行内代码稳底托护。** 高透预设下暗壳赋予 `rgb(var(--dsb-d-rgb) / 0.52)`、浅壳赋予 `rgb(255 255 255 / 0.74)` 衬底与细边框，行内代码文字收敛至 `--dsw-alias-label-primary`（不动 `pre > code` 语法高亮）。
- **体验：左构图人物横向 Scrim 自动镜像。** 水平焦点 `fx < 0.42` 时横向 `task-shade` 自动由 `90deg`（左重右透）切换为 `270deg`（右重左透），避免压暗左侧主体。
- **体验：皮肤市场「使用中 / 已导入」角标与防重复克隆。** 精确匹配同 `versionId` 的已导入卡片点击直接免下载切换并提示；市场同 `sourceId` 更新版本时原地覆盖既有目录（旧扩展名图片同步清理），不追加 `-2` / `-3` 副本。
- **兼容：本地 `/import` 颜色统一归一与 macOS ZIP 资源叉过滤。** `/import` 接入 `normColors(body.colors)`；客户端透传完整 10 项 `colors` 字段并过滤 `__MACOSX/` 与 `._*`；Node 端 `readZipEntries` 支持剥离安全单层顶层目录并拦截 `..`、绝对路径、盘符、`__MACOSX/` 与 `._*`。
- **修复：插件管理与插件市场界面浮层/吸顶栏半透明穿透叠字。** 插件管理页与 `dshmarket` 渲染在 `#root` 内，其任务下拉浮层、详情框与吸顶筛选头消费 `bg-layer-*` / `bg-base`，此前被透明化后压在实心白底卡片上严重叠字。现对齐设置弹窗与右栏思路，在 `div:has(> [data-slot="main"][data-plugin="@deepseek-ai/dsh-client-ui-plugin-manager"])`、`div:has(> [data-slot="main"][data-plugin="dshmarket"])` 与 `[data-plugin="dshmarket"]` 上将明暗双壳四个材质 token 与主栏底色恢复为官方不透明原值（守卫：`verify-skeleton` R5）。
- **守卫**：`verify-skeleton` 升级 `R1`（右栏双壳官方实底）、`R4`（会话头部双壳毛玻璃承托），新增 `R5`（插件管理与插件市场双壳官方实底）与 `R6`（首页/会话双态 Scrim）；`verify-inline` 适配响应式 `html` 兜底规则校验；`verify-color` 新增 `[V10]` 全色相（`0°/60°/120°/180°/240°/300°`）浅色壳 `brand` 亮度封顶断言；`smoke-test` 同步覆盖无滑杆渲染、历史 `visibility` 兼容、显式焦点优先、`fx < 0.42` 镜像 `270deg` 与市场卡片角标/免下载切换。

## 0.4.2（2026-12-21）
- **修复：亮色外观下会话页顶部的页签（对话 / 上下文 / 编队 等）不清晰，换哪张皮肤都一样。** 会话页头部
  （标题行 + 页签行）此前没有任何承托，文字直接压在「背景图 + 薄纱」上，实测这块底色亮度约 0.4——最糟的
  中间调；亮色壳的页签主色又是按纯白底推导的。四张皮肤实测：选中的页签只有 1.2–2.0:1、未选中 1.5–3.2:1
  （小字要求 4.5:1）。现在浅色壳下给头部加一层白色半透明承托 + 毛玻璃（与消息气泡、输入框同属浅色面），
  页签文字改为「主色 / 三级文字色 混 一级文字色」（保留一点皮肤色调但足够深）。实测四张皮肤 7.3–10.7:1；
  深色壳不套用。锚定宿主插槽 `[data-slot="conversation.header"]` 的直接子 `header`。
  守卫：`verify-skeleton` R4（结构与门控）+ `verify-color` V9（按最坏情况算对比度）。

## 0.4.1（2026-12-19）
- **修复：导入皮肤含 `hsl()` 颜色时无法上妆、皮肤面板白屏**。0.4.0 的客户端只按 `#rrggbb` 解析清单里的
  accent / text / muted，遇到 `hsl()` 字符串时对空值做数组解构，抛 `object null is not iterable`
  （调用栈 `rgbToHsl → derivePalettes → themeDefOf → sync`）：皮肤上不了妆；该函数又在面板的渲染路径上，
  所以选中这类皮肤后打开面板，主区域整块白屏，且因选择已持久化而反复触发。0.4.0 的颜色归一
  （`colorToHex`）只覆盖 DreamSkin.cc 图库导入，ZIP / 文件夹导入和磁盘上已有的皮肤不受保护。
  修复：新增 `parseColorToRgb`（`#rrggbb` 与 `hsl()`，容忍 `deg`、逗号语法与 alpha 尾缀），四个颜色入口
  统一走它；解析不了按「该颜色缺席」走派生兜底，不再抛异常。透传进 CSS 的值规范为合法颜色
  （不带 `#` 的 hex 补回 `#`）。已落盘的皮肤无需重新导入。详见 [M3-DESIGN §13](docs/M3-DESIGN.md)。
- **修复：浅色外观下右侧栏内容看不清**。皮肤把 `#root` 内的材质 token 改成半透明，右栏（文件预览、终端，
  以及经 `sidebar.right.*` 槽挂进来的页签）也在 `#root` 内，内容直接垫在背景图上。现在浅色壳下右栏整列的
  `--dsw-alias-bg-base` / `bg-layer-1/2/3` 恢复为官方原值；左侧栏、对话区与深色壳不变。
- **修复：浅色外观下左侧栏的小字看不清**（每个会话右侧的时间标签、快捷键提示、「工作区」表头、底部
  余额）。浅色壳的左栏是主题暗调纱，呈中等亮度的灰蓝，而二 / 三级文字按浅底推导为中灰，10px 的时间
  标签实测对比度仅 1.1:1。现在左栏列上的二 / 三级 / 说明文字改为「主题暗调混白」，时间标签约 3.3:1、
  余额约 4.3:1；一级文字、主区与深色壳不变。
- **修复：皮肤面板加载远端皮肤后不能向下滚动。** 宿主不给面板页提供滚动容器（中间列是
  `overflow:hidden`），面板自己也没管高度，图库一展开、内容超过视口，多出来的部分就被裁掉——卡片只剩
  半截、透出度滑杆够不着。现在面板以视口高为上限、在内部滚动，滚轮不外泄到外层。
- **改版：面板拆成「我的皮肤」「皮肤市场」两个页签**（吸顶的分段控件，左右键可切换，选择不持久化）。
  此前自己的皮肤、当前皮肤的设置和上千条的商店串在一条长页面里，商店每加载一次就把排在它后面的
  透出度滑杆越推越远——这是无限列表「够不到底部」的通病，成熟做法是把「管理已有的」和「浏览更多的」
  分开。现在：
  - 透出度滑杆在「我的皮肤」里，归到「当前皮肤」名下并显示皮肤名，紧跟所选卡片，后面没有长列表；
    未启用皮肤时显示提示；
  - 皮肤市场不再有展开开关，首次进入才加载，切走再切回不重新加载并恢复滚动位置；
  - 页签栏与市场工具栏组成两级吸顶；工具栏里的下拉、搜索框、按钮统一 32px 等高、统一胶囊形，进度文字
    竖直居中且右侧留白，窄的时候搜索框收缩、不折行；
  - 改排序或搜索时立刻回到列表顶部；
  - 图库里点卡片导入并应用后，面板底部浮出提示「已导入并应用 XX」，带「调整透出度」跳转（跳过去会把
    当前皮肤滚进视野），8 秒后自动消失；不自动跳页，保留浏览位置；
  - 图库滚到底自动取下一页（「加载更多」按钮兜底）；首屏加载失败会清空列表并给出「重试」（此前失败后
    没有任何重试入口）；追加下一页失败则保留已加载的部分；
  - 宿主对图库列表请求自动重试一次（上游偶发的连接失败 / 5xx），4xx 不重试。
- **守卫**：新增 `scripts/verify-color.mjs`（[V8]）并接入 `npm run verify`，对颜色解析与调色板推导做
  表驱动验证（合法 / 畸形 / 随机输入零异常、解析失败等价于字段缺席、透传值的 CSS 合法性）；
  `verify-skeleton` 新增 R1（右栏材质规则在位，且只在浅色壳生效）与 R2（左栏小字可读性：三档文字基于主题暗调，且只在浅色壳生效）、R3（面板滚动契约与页签结构：面板自滚动、不外泄、两级吸顶、工具栏等高不折行、未选页签隐藏）；冒烟桩的皮肤清单改为与生产一致的
  `hsl()` 格式——旧的 hex 桩掩盖了上面的崩溃。
- **文档**：新增[故障排查](docs/TROUBLESHOOTING.md)与[宿主接口清单](docs/INTERFACES.md)。

## 0.4.0 (2026-12-17) — 发布名 `dsh-dream-skin-gallery`，npm 已发布 https://www.npmjs.com/package/dsh-dream-skin-gallery/v/0.4.0
- **改名**：npm 名 `dsh-dream-skin` 已被另一换肤插件占用（lllaaa，v12.16.0），发布名改为
  `dsh-dream-skin-gallery`；Loader 条目 id / 设置命名空间 / HTTP 路由（`/api/dsh-dream-skin-gallery/*`）/
  ModuleLoader id 同步改名（避免与同名插件共装时路由冲突）。仓库地址不变。
  发布：取消 `private`、补 `keywords`/`homepage`/MIT `LICENSE`。
- **P0 修复**：安装后设置命名空间缺失。根因 = `@deepseek-ai/schemastery` 误放 `dependencies`
  （pnpm 往 profile 装第二份 3.19.0，宿主为 3.20.0 → 双实例）+ M1 遗留 lockfile 指向不可达内网
  nexus。改为 `peerDependencies`（对齐 dsh-better-sidebar / wallpaper-engine）、加
  `engines.dsh: ^0.3.0-rc.2`、删 lockfile。真机：`Config.listConfigs` status=schema、席位 active。
- **DreamSkin.cc 皮肤市场**（面板内嵌）：列表代理（推荐/最新/热门/精选 + 搜索 + 加载更多）、
  缩略图同源代理（内存缓存 + 列表返回后后台预热）、**点击卡片一键导入并选中**。Node 侧下载
  校验 sha256（= `packageSha256`）、扁平 ZIP 解包只取 `theme.json` + `background.*`、
  `#rrggbbaa`/`rgba()`/`hsl()` 颜色归一为 `#rrggbb`、`appearance: auto → adaptive`、含点号/大小写
  的 `id` slug 化、来源/作者/许可写入 `skin.json`。浏览器 CORS 不放行 127.0.0.1 → 列表/缩略图/
  下载全部经 Host 路由（`/gallery`、`/gallery-thumb`、`/gallery-import`）。
- **修复**：同一页面会话内切换主题时 token 覆盖层不更新（只在首次注册）→ 每次切换重注册
  （`overrideTokens(source)` 按 source 整体替换，旧 disposer 为 no-op）。冒烟测试新增断言。
- **侧栏毛玻璃**：`[data-slot="sidebar"] > div` 加 `backdrop-filter: blur(24px) saturate(1.15)`
  （zcode 同款；底色仍由 `--dsw-specific-sidebar-fill` 驱动）。
- **E2E 工具**：`scripts/dsh-api.mjs`（HMAC cookie 认证探针）、`scripts/shot.mjs`
  （Edge headless + CDP：导航后重 attach、文件上传、探针、截图）。
- 冒烟测试 react stub 补 `useRef`；ROUTE-INDEX 再生（8 条路由）。

## 0.3.0 (2026-11-16)
- M3：模块化源码（7 内联模块）、守卫测试族（verify-*）、色板管线、分发就绪。
- M2（2026-11-12~13）：ZIP 导入、双壳适配、焦点锚定、侧栏分壳调节、
  原子切换、immutable 资产路由、html 兜底色。
- Known Issues：导入皮肤的色板为自动推导，手工精调仍以内置 gothic 为基准。

## 0.1.0 (2026-11-11)
- M1：最小 bundle（背景 + token 覆盖 + scrim）。
