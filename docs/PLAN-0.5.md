# dsh-dream-skin 0.5.0 · 去滑杆精简与可读性/工程加固方案

> 来源：基于 `v0.4.2` 全仓代码走查与 Antigravity `/theme` 实机移植调优反哺整理。
> 目标一句话：**去掉透出度滑杆回归极简开箱即用，修复焦点失效/明暗切换兜底色/整图读盘 3 个隐蔽缺陷，并把浅色壳青绿撞色、代码块托底、左构图镜像纱与市场防重导入一次打磨到位。**

## 1. 版本约束与工程红线

1. **分支规范**：禁止直接提交 `main`；从 `main`（`v0.4.2`）切出功能分支 `feat/0.5.0-preset-tuning-and-fixes` 开发。
2. **对外同步红线**：本轮只完成本地代码、守卫测试（`npm run verify` 全绿）、文档更新、功能分支提交与 `npm pack` 产物校验；**未经用户再次明确确认，不得执行 `git push`、`npm publish` 或改写 `~/.dsh/profiles/desktop` 宿主配置**。
3. **既有守卫不退化**：
   - `scripts/verify-skeleton.mjs` 首条规则锚点必须保持 `html[data-dsb-on] body`（新增根元素规则须放在首条透明守卫之后）；
   - `J3` 严禁在 `background-size` / `background-position` 多值列表中使用 `var()`（规避 Edge 计算期静默失效）；
   - `R1`（浅色壳右栏材质恢复）、`R2`（浅色壳左栏小字可读性）、`R3`（面板自滚动与两级吸顶）、`R4`（浅色壳会话头部承托面与页签对比度）全部保持通过；
   - `@deepseek-ai/schemastery` 与 `react` 保持 `peerDependencies`，严禁移入 `dependencies` 或生成 `package-lock.json`。

---

## 2. 改造清单（M1 → M6）

### M1 · 移除「背景透出度」滑杆，收敛为黄金默认材质与 Scrim（用户指定）

- **UI 精简（`src/client/50-components.js`、`src/client/skeleton.css`、`src/client/10-locale.js`、`locale/*.json`）**：
  - 移除「我的皮肤」页签底部的 `.dsb_current` / `.dsb_panelSliders` / `.dsb_panelSlider` 滑杆区块及 `vis`、`slideVis`、`jumpTargetRef`、`jumpToCurrent` 逻辑。
  - 市场导入成功底部浮条 `.dsb_notice` 移除「调整透出度（`panel.notice.tune`）」按钮，仅保留「已导入并应用 {name}」状态提示与关闭按钮。
  - 清理 `skeleton.css` 中不再使用的 `.dsb_current*`、`.dsb_panelSlider*` 样式规则。
- **配置 Schema 向后兼容（`src/node/index.js`）**：
  - `Config` 中**继续保留** `visibility: z.number().min(0).max(100).default(75).volatile()`（与 `bgPosX` 同级作为兼容保留字段，运行时忽略其值），防止用户已持久化的 `cordis.patch.yml`（如 `visibility: 86`）触发 `schemastery` 校验失败导致设置命名空间丢失。
- **黄金默认参数（`src/client/00-const.js`、`src/client/40-engine.js`）**：
  - 将 `applyAlphas(def)` 收敛为固定黄金档（无需滑杆救场即可兼顾大图通透感与长文阅读）：
    - Scrim 系数 `--dsb-scrim-k` 固定为 `0.35`（对齐此前高透甜点档）；
    - 侧栏保持高可读分壳浓度（暗壳 `--dsb-a-side-d: 0.50` 双层叠加近实底，浅壳 `--dsb-a-side-l: 0.22`）；
    - 主区材质层 alpha 固定在清透不压暗档位（`base/1/2/3` 约 `0.28 / 0.28 / 0.34 / 0.40` 或内置主题自定义 `def.alphas` 映射值，确保明暗双壳实测不发灰、不惨白）。

### M2 · 修复 3 个已核实的隐蔽缺陷

1. **修复作者标定焦点 `fx / fy` 被 `detectInterestCenter` 无条件覆盖（死代码）**：
   - **根因**：`40-engine.js` 中 `detectInterestCenter(def)` 在所有分支（含异常/超时）均 `resolve({ focusX: 0.5, focusY: 0.5 })`，导致 `focus?.focusX ?? def.fx` 永远命中前者，`theme.json` / `skin.json` 的手工焦点从未生效且每次切换必跑 96×96 Canvas 扫描。
   - **修复**：
     - `src/node/index.js`（`writeSkin` / `importFromGallery` / `/import`）与 `50-components.js`：当源清单显式给出合法数值 `art.focusX / art.focusY`（或 `fx / fy`）时原样落盘并写入 `"focusExplicit": true`（未给出时 `fx: null, fy: null`）。兼容既有已落盘 `skin.json`：`focusExplicit === true` 或 `fx !== 0.5 || fy !== 0.5` 视为显式焦点。
     - `src/client/40-engine.js`：内置主题（`THEMES[id]`）及带显式焦点的导入皮肤直接使用 `{ fx: def.fx, fy: def.fy }` 并跳过 `detectInterestCenter`；仅无显式焦点的导入皮肤调用 `detectInterestCenter` 自动测算显著性中心。
2. **修复在线切换 DSH 明/暗外观时 `html` 兜底色不跟随 + 清理 `.dsb_scrim` 孤儿规则**：
   - **根因**：`40-engine.js` 仅在 `applyTheme` 执行瞬间按 `document.body.hasAttribute("data-ds-dark-theme")` 往 `html` 写死内联 `background-color !important`；开启皮肤后切换明/暗模式不触发 `applyTheme`，导致根兜底色残留旧壳（浅切深缩放易闪白）。此外 `skeleton.css` 中 `.dsb_scrim` 与 `--dsb-hero-1..3` 自 `v32` 改用 `body` 背景后已无对应 DOM 节点。
   - **修复**：
     - 删除 `40-engine.js` 对 `root.style.setProperty("background-color", ...)` 的内联写入；
     - 在 `skeleton.css` 首条透明守卫规则**之后**新增响应式根兜底色规则：
       - `html[data-dsb-on]:has(body[data-ds-dark-theme]) { background-color: rgb(var(--dsb-d-rgb)) !important; }`
       - `html[data-dsb-on]:not(:has(body[data-ds-dark-theme])) { background-color: rgb(var(--dsb-l-rgb)) !important; }`
     - 清理 `skeleton.css` 中无主 `.dsb_scrim` 与 `--dsb-hero-1..3`，同步更新 `docs/INTERFACES.md`。
3. **消除 `/list` 路由整图读盘 I/O 放大**：
   - `src/node/index.js` 的 `indexBuiltins()` 与 `listSkins()` 将 `(await readFile(imagePath)).length + "-" + Math.floor((await stat(imagePath)).mtimeMs)` 改为单次 `const st = await stat(imagePath); const rev = `${st.size}-${Math.floor(st.mtimeMs)}`;`。

### M3 · 色彩与阅读区体验升级（反哺自 AGY 实机调优）

1. **浅色壳 `brand` / `--dsw-alias-link` 按 WCAG 相对亮度封顶（防青/绿/黄皮肤在半透明浅底上发虚）**：
   - **背景**：人眼相对亮度 $L = 0.2126R + 0.7152G + 0.0722B$ 中绿色权重占 `71.5%`。原 `derivePalettes` 浅色壳固定 `brand: hsl(aHue, aSat, 38%)`，当皮肤强调色为初音青（`Hue ≈ 180°`）、翠绿或亮黄时，`L=38%` 的实际相对亮度高达 `0.25 ~ 0.40`，在半透明中调画布（亮度 `~0.30`）上对比度跌破 `2:1`。
   - **修复**：在 `src/client/20-color.js` 新增辅助函数 `clampLightnessForMaxLum(hue, sat, startL, maxRelLum)`，使浅色壳 `brand` 的 WCAG `relLum <= 0.045`（保留原色相倾向但自动去亮提深，在亮度 `0.30` 的中调背景上对比度 `>= 4.5:1`，浅底上 `>= 10:1`）。
   - **守卫**：在 `scripts/verify-color.mjs` 新增全色相（`0° / 60° / 120° / 180° / 240° / 300°`）浅色壳 `brand` 相对亮度与中调背景对比度断言。
2. **代码块与行内代码稳底托护（无滑杆高透下代码依然清晰）**：
   - 在 `skeleton.css` 中针对 `html[data-dsb-on] #root pre` 与 `html[data-dsb-on] #root :not(pre) > code` 提供局部稳底保护：
     - 暗壳代码块赋予不低于 `rgb(var(--dsb-d-rgb) / 0.52)` 的沉稳衬底与微边框；
     - 浅壳代码块赋予不低于 `rgb(255 255 255 / 0.74)` 的柔和浅衬底，行内代码文字向 `--dsw-alias-label-primary` 收敛（避免浅色高饱和代码字撞背景色相）。
3. **左构图人物横向 Scrim 自动镜像（`fx < 0.42` → 右重左透）**：
   - 在 `40-engine.js` 的 `applyTheme` 中：当解析出的水平焦点 `fx < 0.42`（主体人物位于画面左侧）时，将 `body` 背景中的横向 `task-shade` 渐变方向由 `90deg`（左重右透）自动切为 `270deg`（右重左透），避免左构图人物脸部被最重的遮罩压暗。

### M4 · 皮肤市场与本地导入体验打磨

1. **市场卡片「已导入 / 使用中」标识与防重复克隆（`src/node/index.js`、`src/client/50-components.js`、`src/client/55-gallery.js`）**：
   - `GallerySection` 接收 `importedList` 与当前激活 `activeTheme`：
     - 通过 `versionId`（匹配 `item.id`）或 `sourceId`（匹配 `item.themeId`）识别已拥有状态，在卡片上展示清晰的「使用中」/「已导入」角标；
     - 若点击的卡片 `item.id` 已在本地存在同 `versionId` 皮肤，直接 `onPick` 切换应用并提示，无需再次请求远端下载；
     - `src/node/index.js` 的 `importFromGallery` 若检测到本地已有同 `sourceId`（即同一市场主题更新版本），原地覆盖更新该目录而非追加 `-2` / `-3` 克隆副本（本地手动 `/import` 无 `sourceId` 时保留重名防覆盖逻辑或同名幂等更新）。
2. **本地导入归一与 macOS ZIP 兼容**：
   - `src/node/index.js` 的 `/api/dsh-dream-skin-gallery/import` 统一对 `body.colors` 执行 `normColors(body.colors)`；`readZipEntries` 支持剥离安全的单层顶层目录前缀（同时严格拦截 `..`、绝对路径与 `__MACOSX/` / `._*`）。
   - `src/client/50-components.js` 的 `importZip` / `importFolder` 过滤 `__MACOSX/` 与 `._*` AppleDouble 资源叉文件，并透传完整的 10 项 `manifest.colors` 字段。

### M5 · 守卫测试更新与全链路验收

- 更新 `scripts/smoke-test.mjs`：
  - 移除对旧透出度滑杆与「调整透出度」按钮的断言，改为断言**面板无滑杆渲染**、**历史 `visibility` 配置字段存在时不报错**、**显式 `fx/fy` 优先于自动检测**、**`fx < 0.42` 时横向渐变切换为 `270deg`**、**市场已装同版本卡片点击直接切换不重复下载**。
- 更新 `scripts/verify-color.mjs`：补齐浅色壳全色相 `brand` 相对亮度上限守卫。
- 运行 `npm run verify` 确保构建 + 全部守卫 + 冒烟 100% 通过。

### M6 · 版本与文档收口（`0.5.0`）

- `package.json` 版本号升至 `0.5.0`；
- 更新 `CHANGELOG.md`（新增 `0.5.0` 章节）、`README.md`、`plugin-detail.zh.md`、`plugin-detail.en.md`、`docs/INTERFACES.md`；
- 执行 `npm pack` 核对产物包体积与文件清单，并在功能分支 `feat/0.5.0-preset-tuning-and-fixes` 完成本地规范化提交（Conventional Commits，不附带 AI 署名）。
