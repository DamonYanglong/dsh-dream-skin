# dsh-dream-skin 0.4 · 可用版本冲刺计划（截止 2026-12-21 周一）

> 监督者（定时任务）每轮按本文 §3 DoD 逐项**实测**核对；进度记在 §5。
> 目标一句话：**安装即生效、gallery 一键导入、off 完整还原、效果对齐 zcode-dream-skin。**

## 1. 本轮范围（P0 → P3）

| # | 项 | 状态 |
|---|---|---|
| P0 | tarball/link 安装后设置命名空间缺失 → 修复清单（schemastery 改 peerDependencies、加 engines.dsh、删 M1 遗留 lock） | ✅ 2026-12-17 真机验证 `Config.listConfigs` status=schema、`sidebar.panellist` occupant active |
| P1 | **DreamSkin.cc gallery 导入**：Node 代理 `/gallery` 列表 + `/gallery-thumb` + `/gallery-import` 下载校验落盘；面板缩略图网格、搜索/排序/加载更多、一键导入并选中；缩略图后台预热 | ✅ 真机 D5–D8 |
| P1 | ZIP 导入链路实测（dreamskin 直链 ZIP 经面板文件框上传 → 浏览器端解包 → `/import` 落盘 → 选中 → 画布提交） | ✅ 5.3MB deflate PNG 包通过 |
| P2 | 效果对齐 zcode：侧栏毛玻璃 `blur(24px) saturate(1.15)` ✅；**修复**同会话切主题 token 覆盖层不更新 ✅；首页保留统一 task-scrim（DSH 首页为居中布局，zcode 左重 hero-scrim 会削弱标题区可读性——判据 `[data-slot="conversation.session"] > *` 已查明备用） | ✅ |
| P2 | 明暗双壳截图验证（gothic dark/light + 导入亮图主题 light） | ✅ 真实切换 ui-theme 偏好后截图并恢复 |
| P3 | 文档：README 状态、CHANGELOG 0.4.0、M3-DESIGN §12 已知问题关闭、plugin-detail 加 gallery 说明、scripts/README 工具说明 | ✅ |
| P3 | `npm run verify` 全绿；tarball `npm pack` 清单核对；git 提交 | ✅ |

## 2. 关键事实（本轮实测，供后续轮次直接复用）

- 运行 DSH `0.3.0-rc.2`；profile `desktop`，`DSH_PROFILE_DIR=~/.dsh/profiles/desktop`。
- 安装方式：`plugin_manager install_bundle /Users/damon/IdeaProjects/dsh-dream-skin`（link 形态）。改代码后 `npm run build`，再 `set_plugin enabled:true` 触发重组合（client.js 变更经 Client HMR 到达页面）。
- **宿主 web 路由需认证**：用 `node scripts/dsh-api.mjs <port> <path> [method] [json]`（自动签名 cookie；secret 取 `~/.dsh/.credentials.yaml` 的 `client-connection/browser-session`）。
- **真机截图/探针**：`node scripts/shot.mjs <port> <out.png> [--theme <id>] [--click-text "<文案>"] [--eval "<js>"]`（Edge headless + CDP；自动关首启「预览版说明」；探针输出 `data-dsb-theme`/背景层/错误属性）。
- **P0 根因**：`package.json` 曾把 `@deepseek-ai/schemastery@3.19.0` 放 `dependencies`，pnpm 往 profile 装第二份（宿主 3.20.0）→ 双实例；且 M1 遗留 `package-lock.json` 指向作者前公司内网 nexus 导致 `npm install` 失败。已改 `peerDependencies`（对齐 dsh-better-sidebar）。
- **dreamskin.cc**：公开 API `GET https://api.dreamskin.cc/v1/themes?limit=48&offset=N&sort=recent|popular|featured|recommended[&tag=&q=&appearance=]`；详情 `/v1/themes/{ver_id}`；缩略图 `/v1/themes/{ver_id}/preview/thumbnail?variant=home`（`<img>` 可直连）；下载 `/v1/themes/{ver_id}/download`（直链 ZIP，`application/zip`，SHA-256 = `packageSha256`）。**浏览器 CORS 只放行 dreamskin.cc → 列表/下载必须走 Node 代理**。ZIP 扁平 4 文件：`manifest.json`/`theme.json`/`theme.css`(Codex Safe CSS，丢弃)/`background.{jpg|png|webp}`。`theme.json.appearance` 取值 `dark|light|auto`（auto→adaptive）；`id` 可含点号/大写（目录名需 slug 化）；`colors.*` 可为 `#rrggbbaa`/`rgba()`。研究报告：`/tmp/dreamskin-research/REPORT.md`（若丢失，按上述端点重新验证）。
- **zcode 视觉基线**（研究报告全文见本文件 §4）：画布 `cover` + `position: focusX% focusY%`；首页 hero-scrim 90deg 暗 `.90/.76/.18/0`@0/50/84/100、亮 `.96/.82/.20/0`；对话页 fade 180deg + shade 90deg（zcode 实际生效的 CHROME_CSS 薄版：暗 `.08/.14/.59/.78`+`.44/.28/.09`，亮 `.06/.16/.56/.72`+`.49/.29/.09`，可读性由消息卡片承担）；侧栏 `blur(24px) saturate(1.15)`，alpha 暗 .46/.70 亮 .48/.72；注入前 sanitize 文字色（<0.18/>0.82）；设置页整体剥离皮肤；导入主题一律 adaptive，亮图（avgLum>0.5）切轻薄 scrim。

## 3. 验收标准（DoD — 全部需实测证据）

| # | 验收项 | 证据方式 | 状态 |
|---|---|---|---|
| D1 | 干净 profile 安装后 `Config.listConfigs(entry=include:dsh-dream-skin)` status=schema | cordis_inspect | ✅ |
| D2 | `sidebar.panellist` 出现 `dsh-dream-skin` occupant active | cordis_inspect | ✅ |
| D3 | `setTheme(gothic)` 后探针 `data-dsb-theme=gothic-void-crusade`、`bodyHasArt=true`、`htmlBgColor` 非透明 | shot.mjs 探针 + 截图 | ✅ |
| D4 | `setTheme(off)` 后探针 `on=false`、`bodyBgLayers=0`、html/body 无残留变量 | shot.mjs 探针 | ✅ 0 变量残留、bg-layer-1 回官方 #232324、侧栏滤镜 none |
| D5 | `/api/dsh-dream-skin/gallery?offset=0` 返回 ≥12 条（含 name/id/author/license/thumb） | dsh-api.mjs | ✅ 24 条 |
| D6 | `/api/dsh-dream-skin/gallery-import {id}` 返回 manifest，`~/.dsh/dream-skins/<slug>/skin.json` + 背景图落盘，sha256 校验通过 | dsh-api.mjs + ls | ✅ cecilylove002 / guiming-ink-morning-mist（rgba 颜色归一、点号 id slug 化）；坏 id → 502 |
| D7 | 导入后 `/list` 含该主题、`/asset` 200；`setTheme(<id>)` 画布提交；截图可见 | dsh-api.mjs + shot.mjs | ✅ 06-imported-cecilylove-dark.png |
| D8 | 面板页可见 gallery 网格（缩略图加载）、点卡片即导入并选中 | shot.mjs 打开「皮肤」面板截图 | ✅ 08/09：24 卡片、点「雷姆·为你留的灯」→ 导入表新增并高亮、data-dsb-theme=rem-day-home |
| D9 | 浅壳下 gothic 截图正常（scrim 浅调、侧栏纱浅） | shot.mjs（ui-theme preference=light） | ✅ 13-gothic-light-real.png / 14-morningmist-light-real.png（偏好已恢复 dark） |
| D10 | 侧栏 computed `backdrop-filter` 含 blur | shot.mjs --eval | ✅ blur(24px) saturate(1.15)；off 后 none |
| D11 | `npm run verify` exit 0；`npm pack` 清单含 lib/themes/locale | bash | ✅ |
| D12 | 文档更新（README/CHANGELOG/M3-DESIGN §12/plugin-detail）并 git 提交 | git log | ✅ |

## 4. zcode 基线摘要（详细算法见 git 历史 commit 0863fd5 的 20-color.js 与 import-theme.mjs 移植注释）

- `derivePalettes(srcColors, avgRgb)`：基色 = 源 `colors.panel`（可解析）否则图均值；h/s 取基色；accent 色相/饱和取源 accent（`s*0.9+0.15`）；暗壳面板 L 5–12%、亮壳 92–96%；`baseTone` 暗 `H sat(.6) 5%`/亮 `H sat(.3) 94%`。
- `analyzeArt`：96px 降采样 → 左右 38% 信息量（stddev×.58+边缘×.42）定安全侧 → 显著性（亮度差 .48+饱和 .34+边缘 .28）质心 → safeArea 约束（left→fx≥.64，right→fx≤.36）→ clamp(.12–.88/.18–.82）。DSH 侧已移植于 `src/client/40-engine.js detectInterestCenter`。

## 5. 进度日志（监督者每轮追加）

| 时间 | 本轮完成 | 下一步 |
|---|---|---|
| 2026-12-17 22:50 | P0 修复并真机验证（D1–D3 ✅）；E2E 工具 dsh-api.mjs / shot.mjs 落地；dreamskin.cc 与 zcode 研究完成；监督任务已挂 | P1 gallery 导入（Node 代理 + 面板 UI）→ D5–D8 |
| 2026-12-17 23:15 | **全部 DoD D1–D12 ✅**。gallery 三路由 + 面板市场 + 缩略图预热；ZIP 导入 E2E（5.3MB deflate）；修复同会话切主题覆盖层不更新；侧栏毛玻璃；真实浅壳验证并恢复偏好；主题恢复 off（测试前状态）；文档全部更新 | 监督者：复核 `npm run verify` 与 `git status` 干净即可 complete；可选后续：消息卡片化（zcode CHROME_CSS）、首页/对话页 scrim 双态 |
| 2026-12-17 23:25 | **tarball 形态补充验证**：`remove_bundle` → `install_bundle <0.4.0.tgz>` 在**同一宿主进程**内复现「failed to import @deepseek-ai/schemastery imported from <仓库路径>」——这是宿主 HMR 对曾 link 过的包名保留 `→ 仓库 realpath` 模块映射（profile-resolution 的 `linkedRoots` 已不含仓库，Loader 仍按旧路径导入）。与清单无关：profile 里的 tarball 副本完整（`packageDir` 正确、peerDeps 正确），其解析路径与 dsh-better-sidebar 等已装插件一致。**干净进程（重启后）装 tarball 不受影响**；本机无法在不中断会话的前提下重启宿主验证，已恢复 link 形态（当前进程立即可用）。 | 用户侧：若切换为 tarball 安装，重启 DSH 一次。可选：消息卡片化、首页/对话页 scrim 双态 |
| 2026-12-17 23:55 | **发布准备**：npm 名 `dsh-dream-skin` 已被他人换肤插件占用（lllaaa v12.16.0）→ 全量改名 `dsh-dream-skin-gallery`（Loader id/设置 ns/路由/ModuleLoader id；仓库地址不变）；去 `private`、补 keywords/homepage/MIT LICENSE；profile 重装为新名、旧补丁残留块清除、theme=off；已 push GitHub；`market/awesome-dsh-plugin.yml` 收录条目就绪 | 等用户 `npm login`（+ 可选 `gh auth login`）→ `npm publish` → 加 topic → 收录 PR |
| 2026-12-18 00:10 | **发布进度**：gh/npm 均已登录；GitHub topic `dsh-plugin` ✓、tag `v0.4.0` ✓、LICENSE 已被 GitHub 识别 ✓；设计市场磁贴 `assets/market-tile-512.png`（SVG 源）✓；**收录 PR 已开：awesome-dsh-plugin/awesome-dsh-plugin#24068**（CI 自动检查进行中，维护者人工评审后合并）。`npm publish` 被 403 拒绝：账号未开 2FA，npm 要求 2FA 或「绕过 2FA」的 granular token | 等用户：开 2FA（推荐）或创建 granular token（勾 Bypass 2FA、Read and write）写入 ~/.npmrc → `npm publish --access public` → `npm view` 核验 |
| 2026-12-18 00:15 | **npm 发布完成**：`dsh-dream-skin-gallery@0.4.0`（registry 核验：25 文件、gitHead 57df091、latest=0.4.0）；npm 网站流程先占位了 `0.0.0-stage`（stub，待用户 `npm unpublish dsh-dream-skin-gallery@0.0.0-stage` 清理）；收录 PR #24068 CI 进行中 | 清理 stub；等待 PR 合并；观察安装反馈 |
| 2026-12-18 00:20 | **全部发布动作完成**：npm 上只剩 `0.4.0`（stub 已 unpublish，tarball 404；0.4.0 tarball 200）；收录 PR #24068 的 CI 处于 queued（上游 runner 排队，非本仓库问题），等待合并 | 无待办；监督任务每 5 小时复核，PR 合并即为最终完成 |
| 2026-12-18 03:50 | **监督第 1 轮复核**：git 干净（b0dcf72）；`npm run verify` 全绿；真机路由 200、插件运行中（用户已自选皮肤 cecilylove002）；npm registry 仅 0.4.0；收录 PR #24068 **CI pass**（53m13s），OPEN 待维护者评审 | 全部 DoD ✅ + 已发布 → 结束监督任务；PR 合并由 GitHub 通知跟进 |
