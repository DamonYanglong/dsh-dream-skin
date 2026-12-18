# 故障排查（dsh-dream-skin-gallery）

> 每条按「症状 → 原因 → 处理」组织；条目末尾的「维护者判据」是定位证据与命令，普通读者可以跳过。
> 事实核对日 2026-12-18。「已修复，待发布」= 修复已在仓库完成、尚未发到 npm（当日 npm 最新为 0.4.0）。
> 标「未验证」的是按代码或宿主源码推出、尚未真机复现的结论。

| 你遇到的现象 | 对应条目 |
|---|---|
| 选中某张导入皮肤后不生效；打开皮肤面板主区域整块白屏，之后每次点面板都再白一次 | §1 |
| 点皮肤卡片没反应，也没有任何报错；此前在插件市场里点过本插件的「开关」 | §2 |
| 浅色外观下，右侧栏（文件预览、终端等）里的内容看不清 | §3 |
| 配置文件里残留旧的 `dsh-dream-skin` 行；选好的皮肤自己变成了「关闭」 | §4 |
| `dsh plugin add` 装不到刚发布的版本 | §5 |

## 1. 导入皮肤含 `hsl()` 颜色：皮肤不上妆，皮肤面板白屏

**状态**：已修复，待发布。已发布的 0.4.0 受影响。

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

**状态**：已修复，待发布。已发布的 0.4.0 受影响（仅浅色外观）。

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

## 维护者：通用排查入口

- `<html>` 上的属性：`data-dsb-on`（皮肤已开启）、`data-dsb-theme`（当前主题 id）、`data-dsb-error`（最近一次
  被 `reportError` 记下的阶段错误，如 `import-list` / `slots`；控制台同文，前缀 `[dsh-dream-skin-gallery]`）。
- `window.__dsb__`：`current`（当前主题 id）、`themes`（内置主题）、`imported`（导入皮肤 id）、`setTheme(id)`。
  `setTheme()` 的返回值只表示「id 是已知主题」，它不等待宿主的写入结果。
- 已认证 API 探针与截图工具：`scripts/dsh-api.mjs`、`scripts/shot.mjs`，用法见
  [scripts/README.md](../scripts/README.md)。
