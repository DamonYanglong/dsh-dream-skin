# 故障排查（dsh-dream-skin-gallery）

> 每条按「症状 → 原因 → 处理」组织；条目末尾的「维护者判据」是定位证据与命令，普通读者可以跳过。
> 事实核对日 2026-12-18（§9 为 2026-12-21，§10 为 2026-12-28）。§1–§8 的修复随 0.4.1 发布（2026-12-19），§9 的修复随 0.4.2 发布（2026-12-21），§10 的修复随 0.5.1 发布；「受影响」指修复版本之前的已发布版本。
> 标「未验证」的是按代码或宿主源码推出、尚未真机复现的结论。

| 你遇到的现象 | 对应条目 |
|---|---|
| 选中某张导入皮肤后不生效；打开皮肤面板主区域整块白屏，之后每次点面板都再白一次 | §1 |
| 点皮肤卡片没反应，也没有任何报错；此前在插件市场里点过本插件的「开关」 | §2 |
| 浅色外观下，右侧栏（文件预览、终端等）里的内容看不清 | §3 |
| 浅色外观下，左侧栏里的小字看不清（每个会话右侧的时间标签等） | §7 |
| 皮肤面板里加载远端皮肤后不能向下滚动；卡片只剩半截、滑杆够不着；工具栏控件不齐 | §8 |
| 皮肤市场提示「市场暂不可用」 | §8 |
| 亮色外观下会话页顶部的页签（对话 / 上下文 / 编队）不清晰 | §9 |
| DSH 升级后，插件里本插件显示「不兼容」或被停用，皮肤整体不生效 | §10 |
| 配置文件里残留旧的 `dsh-dream-skin` 行；选好的皮肤自己变成了「关闭」 | §4 |
| `dsh plugin add` 装不到刚发布的版本 | §5 |

## 1. 导入皮肤含 `hsl()` 颜色：皮肤不上妆，皮肤面板白屏

**状态**：0.4.1 已修复。0.4.0 受影响。

**症状**
- 选中某张导入的皮肤后，界面没有变化（皮肤不上妆）。
- 此时打开皮肤面板，主区域整块白屏。这次选择已经被保存，所以之后每次点开面板都会再白一次。
- 重启 DSH 不能恢复。

**原因**
- 出问题的皮肤，清单（`skin.json`）里的颜色是 `hsl(...)` 字符串（例如 `"hsl(225.2 6.8% 90.0%)"`），不是 `#rrggbb`。
- 0.4.0 的客户端只认 `#rrggbb`。解析 `hsl()` 得到空值后，计算调色板时抛出异常，皮肤因此上不了妆。
- 皮肤面板在渲染时要给「当前选中的皮肤」算一遍配色，于是面板也跟着崩，表现为整块白屏。选择已经保存，
  所以每次打开面板都会重新触发。
- 这类皮肤从哪来：面板里的 ZIP / 文件夹导入会把清单里的颜色原样写盘。从 DreamSkin.cc 皮肤市场一键导入的
  皮肤在写盘前已统一转成 `#rrggbb`，不受影响。

**处理**
- 升级到包含修复的版本（发布后见 [CHANGELOG](../CHANGELOG.md)）。修复后的客户端同时认 `#rrggbb` 和 `hsl()`；
  解析不了的颜色按「没有这个颜色」处理、走原有的派生兜底，不再抛异常。已经落盘的皮肤不用重新导入。
- 0.4.0 上的临时办法：把出问题的皮肤目录移出 `~/.dsh/dream-skins/`。插件找不到这张皮肤，会自动按「关闭」
  处理，面板恢复正常。皮肤目录名就是皮肤 id，下面的命令可以列出清单里含 `hsl(` 的皮肤：

  ```bash
  grep -l 'hsl(' ~/.dsh/dream-skins/*/skin.json
  ```

**维护者判据**
- 宿主日志出现 `slot entry crashed in 'main'`；异常栈 `rgbToHsl → derivePalettes → themeDefOf → sync`。
- 崩溃点：`src/client/20-color.js` 的 `derivePalettes()`。0.4.0 只用 `hexToRgbArr()`（仅认 `#rrggbb`）解析
  accent / text / muted，非 hex 得 `null`，随后 `rgbToHsl(null)` 抛 `TypeError: object null is not iterable`。
  `src/client/40-engine.js` 的 `themeDefOf()` 调用它；面板（`src/client/50-components.js`）渲染时又会调用
  `themeDefOf()`。
- 0.4.0 的覆盖缺口：宿主侧 `src/node/index.js` 的 `colorToHex` / `normColors` 只接在图库导入（`/gallery-import`）
  这一条路上；旧的 `/import` 路由把 `colors` 原样落盘，磁盘上已有的皮肤也不会被回填。该处注释说「不归一会
  静默回退到默认底色」，这只对 `background` 成立，其余三个角色是抛异常。
- 修复位置：`src/client/20-color.js`（新增 `parseColorToRgb`，四个颜色入口统一走它）、`src/client/40-engine.js`
  （背景色解析）；冒烟桩改为与生产清单同构的 hsl 格式（`scripts/smoke-test.mjs`）。
- 另一条恢复路径：设置里的皮肤下拉行（「账号菜单 → 设置 → 通用设置」）不经过面板。修复后的版本已实测可经它
  切换皮肤；0.4.0 上面板白屏时能否靠它改选，未验证。

## 2. 点皮肤卡片没反应、没有任何报错（在插件市场里点过本插件的「开关」之后）

**状态**：由插件市场的热挂载与本插件的条目并存引起（环境状态），重启 DSH 即可恢复。本插件目前对此没有
自保护，写入被拒时也不提示（见「维护者判据」）。

**症状**
- 在皮肤面板里点卡片没有任何反应。
- 控制台没有报错，配置文件也没有变化。
- 此前在 DSH 插件市场（dshmarket）里对本插件点过「开关」。

**原因**
- dshmarket 为了让插件「不用重启就能用」，会在当前进程里把插件热挂载成它自己的一个条目，同时又把插件包加回
  DSH 的配置。结果是同一个进程里本插件被加载了两份。
- 皮肤面板保存选择时，写入的是插件包自带的那一份（设置命名空间 `dsh-dream-skin-gallery`）。两份并存时这一份
  不是活跃实例，宿主的设置清单里没有它，写入拿不到修订号、被宿主拒绝。客户端只是悄悄重新读了一遍设置，
  所以界面和配置都没有任何变化，也没有报错。

**处理**
- 重启 DSH。dshmarket 每次启动时会清理热挂载层（删除 `hot-*.yml`），重启后只剩插件包自带的一份，选皮肤
  恢复正常。
- 以后不要用插件市场里的「开关」来重载本插件；需要重载就重启 DSH。

**维护者判据**
- 宿主内 `Config.listConfigs(name=dsh-dream-skin-gallery)` 返回两条：`include:dsh-market:mkt-…` 与
  `include:dsh-dream-skin-gallery`。热挂载条目的 id 形如 `mkt-dsh-dream-skin-gallery`，文件为
  `<profile>/.dsh-market/hot-<n>.yml`。
- `/api/settings/describe` 返回的 `namespaces` 不含 `dsh-dream-skin-gallery`。
- 机制（依据已安装 DSH `@deepseek-ai/dsh` 0.3.0-rc.4 的包内源码，2026-12-18 只读核对；拒绝报文未抓包）：
  - 客户端表单写入时，带的修订号取自 describe 给出的 `revision`。命名空间不在清单里时，表单是 `unavailable`、
    修订号是 `undefined`，请求体里没有 `expectedRevision`。
  - 宿主提交写入前会重新读一遍设置清单，要求目标命名空间此刻仍在清单里；不在则抛错，归为
    `settings/rejected`。按源码，`expectedRevision` 缺省的语义是「不做修订号比对」，所以拒绝更可能来自
    「写入目标不是活跃条目」，而不是缺了修订号。
  - 客户端 `set()` 被拒时返回 `false` 并重新读取设置。本插件的调用处（`src/client/50-components.js` 的 `pick`）
    不检查这个返回值，用户因此看不到任何提示。
- 清理逻辑在 dshmarket 的 `lib/routes.js` 启动处（`cleanHotDir`，删除 `hot-*.yml`）。

## 3. 浅色外观下，右侧栏里的内容看不清

**状态**：0.4.1 已修复。0.4.0 受影响（仅浅色外观）。

**症状**
- DSH 外观为浅色时，右侧栏（文件预览、终端，以及其它插件挂进右侧栏的页签）里的内容看不清，像是直接叠在
  背景图上。左侧栏和对话区不受影响。

**原因**
- 皮肤为了让背景图透出来，把应用主区域（`#root` 内）的底色材质改成了半透明。
- 右侧栏也在 `#root` 里面，内容没有实底衬托，直接垫在背景图上。

**处理**
- 升级到包含修复的版本：浅色外观下，右侧栏整列的底色恢复为官方的纯白材质，不再透出背景图。左侧栏、对话区
  不变，深色外观不变。
- 0.4.0 上的缓解办法（未验证）：把面板里的「背景透出度」滑杆调到最低，或改用深色外观。

**维护者判据**
- 实测（2026-12-18）：修复前右栏内容区底色为「白色 33% 透明」，修复后为纯白；左栏、对话区不受影响。
- 修复位置：`src/client/skeleton.css`，规则
  `html[data-dsb-on]:not(:has(body[data-ds-dark-theme])) div:has(> [data-slot="rightbar"])`，把
  `--dsw-alias-bg-base`、`--dsw-alias-bg-layer-1`、`--dsw-alias-bg-layer-2`、`--dsw-alias-bg-layer-3` 恢复为
  `var(--dsw-static-neutral-bluish-00)`。右栏列是 `#root` 的后代，在它上面直接声明即可覆盖从 `#root` 继承来的
  半透明值。只在浅色壳生效，深色壳刻意不改。
- 守卫：`scripts/verify-skeleton.mjs` 的 R1（规则在场 + 浅色壳门控）。它只检查规则文本，宿主改了右栏的 DOM
  锚点时查不出来。

## 4. 旧版本留下的东西

### 4.1 配置文件里有旧的 `dsh-dream-skin` 行
- **症状**：profile 的 `cordis.patch.yml` 里残留 `- id: dsh-dream-skin` / `name: dsh-dream-skin` 这样的行。
- **原因**：插件改名前（npm 包名还叫 `dsh-dream-skin` 时）安装过。
- **影响与处理**：对现在的版本没有影响，可以删除，也可以不管。

### 4.2 选好的皮肤变成了「关闭」
- **症状**：之前选的皮肤不见了，皮肤处于关闭状态，没有报错。
- **原因**：配置里记着的皮肤已经不存在（例如皮肤目录被移走或删除）。插件把不存在的皮肤按「关闭」处理。
- **影响与处理**：下次在面板里选皮肤时，这条旧记录会被覆盖；无需手动清理。

**维护者判据**
- 皮肤目录：`~/.dsh/dream-skins/<id>/`（`skin.json` + `background.*`）。列表接口每次重新扫描这个目录，目录不在
  或清单损坏的皮肤不会出现在列表里（`src/node/index.js` 的 `listSkins`）。
- 配置字段 `theme` 是任意字符串（内置 id、导入皮肤 id 或 `off`）；未知 id 由客户端安全退化为 `off`
  （`src/client/40-engine.js` 的 `sync`）。

## 5. 安装：`dsh plugin add` 装不到刚发布的版本

**症状**：新版本已经发到 npm，不带版本号的 `dsh plugin add dsh-dream-skin-gallery` 却装不到它。

**原因**：`dsh plugin add` 不安装发布未满 24 小时的版本（来源：市场文档的说明，2026-12-18 记录）。

**处理**：写明版本号安装，例如 `dsh plugin --profile <name> add dsh-dream-skin-gallery@0.4.0`。

**维护者判据**
- 自测、写文档、回复用户时都写明版本号；发布当天不要用不带版本号的命令去验证「是否发布成功」。

## 6. 面板里的 DreamSkin.cc 图库偶尔加载失败

**症状**：打开面板里的皮肤市场，列表提示加载失败；稍后再开又正常。

**原因**：列表由宿主代理转发自 `api.dreamskin.cc`，上游偶发请求失败时宿主路由返回 502。

**处理**：重试即可。

**维护者判据**
- 宿主路由 `/api/dsh-dream-skin-gallery/gallery` 返回 502，几秒后重试返回 200（2026-12-18 端到端测试中两次
  遇到，均为首次请求失败、重试成功）。
- 上游超时是 20 秒（`src/node/index.js` 的 `upstream()` 默认 `timeoutMs`），不是超时设得过短。

## 7. 浅色外观下，左侧栏里的小字看不清

**状态**：0.4.1 已修复。0.4.0 受影响（仅浅色外观）。

**症状**
- 每个会话右侧的时间标签（如「3 分钟」「1 个月」）几乎看不见。
- 同样看不清的还有：快捷键提示（⌥ ⌘ N）、「工作区」表头、底部的余额小字。
- 会话标题和菜单项正常。深色外观下全部正常。

**原因**
- 浅色外观下，左栏是「主题暗调纱」，实测呈中等亮度的灰蓝；而二级 / 三级文字是按「浅色底」推导的中灰。
  两者亮度几乎相同，10px 的时间标签对比度只有 1.1:1（小字可读的底线是 3:1）。
- 深色外观下文字是浅色，所以没有这个问题。

**处理**
- 升级到包含修复的版本：左栏里的二级 / 三级 / 说明文字改为「主题暗调混白」，时间标签约 3.3:1、余额约
  4.3:1。会话标题、主区和深色外观都不变。
- **仍未覆盖**：用主题强调色写的小字。例如费用统计插件在左栏底部显示的「平价 · 60小时后进入高峰」
  （青色），在灰蓝底上实测仍只有约 1.4:1。青、绿这类高亮度色相在这种底色上要压到 3:1 就得接近黑色，
  会失去强调色的意义，所以没有一并处理。

**维护者判据**
- 实测（2026-12-18，初音皮肤，浅色外观，透出度约 76）：左栏背景约 `rgb(121, 137, 152)`；时间标签颜色
  取自 `--dsw-alias-label-tertiary`（`hsl(215.3 12.1% 52.0%)`），修复前 1.09:1，修复后 3.30:1；二级文字
  1.98:1 → 4.33:1；一级文字 4.40:1 不变。
- 修复位置：`src/client/skeleton.css`，规则
  `html[data-dsb-on]:not(:has(body[data-ds-dark-theme])) div:has(> [data-slot="sidebar"])`，把
  `--dsw-alias-label-secondary` / `tertiary` / `caption` 置为 `color-mix(in srgb, rgb(var(--dsb-d-rgb)) N%, white)`
  （二级 90%，三级与说明 82%）。取「主题暗调」而不是写死灰色：暗调就是纱的本色，换皮肤、纱变深时依然成立。
- 守卫：`scripts/verify-skeleton.mjs` 的 R2（三档文字必须基于主题暗调，且只在浅色壳生效）。它只检查规则
  文本，实际对比度要在真实页面里量。
- 量法：在页面里取标签的计算颜色，从截图取标签旁无文字处的背景色，按 WCAG 相对亮度算对比度。

## 8. 皮肤面板不能滚动；皮肤市场加载失败

### 8.1 加载远端皮肤后，面板不能向下滚动

**状态**：0.4.1 已修复。0.4.0 受影响。

**症状**
- 在皮肤面板展开「皮肤市场」、卡片加载出来之后，面板滚不动：卡片在视口底部只剩半截，
  排在后面的「背景透出度」滑杆够不着。
- 滚轮和滚动条都没反应。

**原因**
- 宿主给面板页的容器不提供滚动：中间列是 `overflow: hidden`，面板的祖先链里没有任何一层能滚。
  而面板自己既没限高也没设滚动，内容一超过视口就被裁掉。

**处理**
- 升级到包含修复的版本。面板会在自己内部滚动；并且面板拆成了「我的皮肤」「皮肤市场」两个页签：
  透出度滑杆在「我的皮肤」里紧跟所选皮肤，不再排在商店列表后面；「皮肤市场」页签里排序 / 搜索栏
  吸顶、滚到底自动取下一页、显示「已显示 N / 共 M」进度。

**维护者判据**
- 修复前面板的计算样式 `overflow-y: visible`、高度等于内容高度（远大于视口）；修复后
  `overflow-y: auto`、可视高度不超过视口，`scrollTop` 可以变化而 `document.scrollingElement.scrollTop` 保持 0。
- 页签栏吸顶后应从面板顶边（0px）盖到页签底边，工具栏紧贴其下；若量到页签停在面板顶边下方一段
  （等于面板上内边距），并且那一段漏出滚动的内容，是 `.dsb_tabs` 的 `top` 没有按 `--dsb-panel-pad-y`
  向上偏移——吸顶是相对滚动容器的「内容盒」定位的。
- 修复位置：`src/client/skeleton.css` 的 `.dsb_panel`（`max-height: 100%` + `overflow-y: auto` +
  `overscroll-behavior: contain`）、`.dsb_tabs`（第一级吸顶）与 `.dsb_galleryControls`（第二级吸顶）。
  取 `max-height` 而非 `height`：父容器高度不确定时它退化成「不限高」，不会把面板压成 0 高。
  页签与滚动位置记忆在 `src/client/50-components.js`，市场列表在 `src/client/55-gallery.js`。
- 守卫：`scripts/verify-skeleton.mjs` 的 R3。真实滚动、吸顶位置与对齐要在浏览器里量。

### 8.2 皮肤市场提示「市场暂不可用」

**症状**：展开图库后显示「市场暂不可用： …」，列表是空的。

**原因**：列表由宿主代理转发自 `api.dreamskin.cc`，上游偶发请求失败（连接失败或 5xx）；当天多次实测为
首次失败、几秒后重试即成功（见 §6）。

**处理**
- 点「重试」。包含修复的版本里，首屏失败会清空列表并给出「重试」按钮；此前失败后没有任何重试入口，
  只能改排序才触发重新加载。
- 宿主侧已对列表请求自动重试一次（间隔很短），多数瞬时失败用户感觉不到。持续失败多半是网络不通。

**维护者判据**
- 宿主路由 `/api/dsh-dream-skin-gallery/gallery` 返回 502；逻辑在 `src/node/index.js` 的
  `upstreamJsonRetry()`（只重试一次；4xx 不重试）。
- 客户端的失败语义：首屏（展开 / 改筛选 / 搜索）失败 → 清空并显示错误与「重试」；追加下一页失败 →
  保留已加载的，「加载更多」即重试（`src/client/55-gallery.js`）。

## 9. 亮色外观下，会话页顶部的页签（对话 / 上下文 / 编队）不清晰

**状态**：0.4.2 已修复。0.4.0、0.4.1 受影响，且与用哪张皮肤无关。

**症状**：亮色外观 + 任意皮肤，会话页顶部「对话 / 上下文 / 编队」等页签发虚，选中的那个几乎融进背景。

**原因**
- 会话页头部没有承托，页签文字直接压在「背景图 + 薄纱」上；实测这块底色亮度约 0.4，是最糟的中间调。
- 浅色壳的页签主色是按纯白底推导的，到了中间调上只剩 1.2–2.0:1。

**处理**：升级到 0.4.2。

**已知、暂不处理**：暗色外观下这张修复不套用。图本身是深色的皮肤（初音、Gothic、女孩喝啤酒）和官方
在暗色下是浅字压深纱，实测 5–12:1，清楚。浅色图的皮肤（如 Rikka 的线稿）在暗色下深色纱盖浅图，
又成了中间调：选中的页签约 5.3:1 尚可，未选中的约 2.2:1 发虚。2026-12-21 与用户确认先不动——
为一张皮肤给另外三种本来干净的透明头部加深色带不划算；若要修，做法是与浅色壳对称：暗色壳下给头部
加深色半透明承托 + 毛玻璃，页签文字往浅色方向混（多皮肤实测脚本见下）。

**维护者判据**
- 浅色壳下 `[data-slot="conversation.header"] > header` 的计算样式应有非透明 `background-color` 与
  `backdrop-filter`；页签文字颜色是 `color-mix(...)` 的计算结果（DevTools 里显示为 `color(srgb …)`）。
- 对比度要量真实截图（文字背后的像素），不能只看颜色值：`~/.dsh/dsh-dream-skin-e2e/header-legibility.mjs`
  + `header-legibility.py`，多皮肤 × 指定外观。
- 规则在 `src/client/skeleton.css` 的 R4 段；锚点是宿主插槽名，若宿主改了 `conversation.header` 插槽，
  规则会整体失效（守卫 R4 只查规则在位，查不出锚点失效，要以实测为准）。

## 10. DSH 升级后，插件显示「不兼容」或被停用

**症状**
- 插件市场 / 插件管理里本插件一行显示「不兼容」（错误码 `incompatible-version`），皮肤整体不生效，像没装一样。
  皮肤目录和设置都没动过；换皮肤、重装插件都不管用。
- 启动 DSH 时的日志里有这样一行（版本号随实际变化）：
  `dsh: skipping profile bundle "dsh-dream-skin-gallery": Error: Plugin dsh-dream-skin-gallery@0.5.0 is incompatible with dsh 0.4.0-rc.1: requirements {"engines.dsh":"^0.3.0-rc.2"}.`
  被停用的单行插件则是 `dsh: disabling profile plugin <id>: <reason>`。插件面板里「已启用」只记录你的选择，不代表兼容判定。

**原因**
- 插件在 `package.json` 的 `engines.dsh` 里声明支持的 DSH 版本范围；DSH 在启动和安装时按**正在运行的版本**核对，
  不满足就拒绝加载。0.4.0–0.5.0 写的是 `^0.3.0-rc.2`，含义是「`>=0.3.0-rc.2` 且 `<0.4.0`」——DSH 升到 0.4.0 之后
  就被排除在外。这是声明过期，不是宿主改了插件依赖的接口（2026-12-28 对 0.4.0-rc.1 逐项核对，
  见 [INTERFACES.md](INTERFACES.md) 的复核记录）。
- 一个容易踩的细节：DSH 判定范围用的是 `semver.satisfies(version, range, { includePrerelease: true })`
  （`@deepseek-ai/dsh-app-boot`），和 npm 命令行的默认规则不同。默认规则下，带预发布后缀的范围只接受同一版本号的
  预发布版；`includePrerelease` 下预发布版按普通版本参与比较，只限下界的 `>=X` 会接受之后的所有版本。
  别拿 `npx semver` 的默认结果下结论。

**处理**
- 升级到 0.5.1：范围改为 `>=0.3.0-rc.2`（只限下界），以后 DSH 升级不需要重新发插件。
- **不要用「版本豁免」绕过**：豁免是风险接受而不是修复，而且每次宿主升级都要重做一遍。自己维护的插件应改范围
  （宿主自带文档 `dsh-doc/references/dsh-version.md` 同此说法）。

**升级 DSH 之后怎么做自检**
1. 在 DSH 会话里（或任何设了 `DSH_INSTALL_DIR` 的终端）跑 `npm run verify`：`verify-package` 的 J7 会读本机正在
   运行的 DSH 版本，核对它在 `engines.dsh` 范围内。桌面版的 CLI 包在 `app.asar` 归档里，普通 node 读不到，
   J7 会用 DSH 会话注入的 `DSH_NODE_EXECUTABLE` 兜底。
2. 读升级指南 `$DSH_INSTALL_DIR/docs/upgrade-guide/README.md`：从插件上次核对的版本那一节往后，逐条对
   [INTERFACES.md](INTERFACES.md) 的清单。
3. 真机验证：把包装进隔离 profile 启动，确认启动日志没有 `skipping profile bundle`，再跑
   `~/.dsh/dsh-dream-skin-e2e/` 回归。

**已知风险**
- 只限下界意味着：以后宿主若真的破坏了插件依赖的面，插件不会被干净拒绝，而是可能「装上了但表现不对」（某块
  样式失效、面板空白等）。这类问题只能靠上面的自检和回归发现，表现按 [INTERFACES.md](INTERFACES.md)
  「失效时的表现」一列排查。

**维护者判据**
- 判定实现在 `@deepseek-ai/dsh-app-boot/lib/index.js`（0.4.0-rc.1 只读核对）：
  `function satisfies(runtimeVersion, range) { return range.trim() !== "" && semver.satisfies(runtimeVersion, range, { includePrerelease: true }); }`
  空、非法或 `workspace:` 范围拒绝所有版本；有 `engines.dsh` 时它独自决定，不再看 DSH 的 peerDependencies 范围。
- `scripts/verify-package.mjs` J7 三层：① 自带的迷你求值器 `scripts/semver-lite.mjs` 先对标准答案表（DSH 内置
  semver 7.8.6 生成）；② `engines.dsh` 对策略表（必须接受下界、0.4.0-rc.1 及之后的正式版与预发布版，必须拒绝
  更早版本）；③ 本机宿主核对。
- 2026-12-28 实测：0.5.1 开发包在隔离 profile（宿主 0.4.0-rc.1）启动无 skipping，宿主路由 200，多皮肤头部可读性
  全部达标；页签面板 14/16、右栏矩阵 20/22——4 项失败均为 0.5.0 的有意变更（删掉滑杆、暗壳右栏改官方实底）而
  回归脚本的预期未更新，与本修复无关。

## 维护者：通用排查入口

- `<html>` 上的属性：`data-dsb-on`（皮肤已开启）、`data-dsb-theme`（当前主题 id）、`data-dsb-error`（最近一次
  被 `reportError` 记下的阶段错误，如 `import-list` / `slots`；控制台同文，前缀 `[dsh-dream-skin-gallery]`）。
- `window.__dsb__`：`current`（当前主题 id）、`themes`（内置主题）、`imported`（导入皮肤 id）、`setTheme(id)`。
  `setTheme()` 的返回值只表示「id 是已知主题」，它不等待宿主的写入结果。
- 已认证 API 探针与截图工具：`scripts/dsh-api.mjs`、`scripts/shot.mjs`，用法见
  [scripts/README.md](../scripts/README.md)。
