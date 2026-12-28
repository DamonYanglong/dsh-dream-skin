# DSH Dream Skin

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）Web GUI 换肤的
插件：全页背景图 + 方向渐变 scrim + 侧栏毛玻璃 + `--dsw-alias-*` 语义色重绑 + **DreamSkin.cc
皮肤市场一键导入**。视觉范式继承
[zcode-dream-skin](https://github.com/DamonYanglong/zcode-dream-skin) 与其上游
[Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin)（MIT），
工程范式从「CDP 注入」迁移到「DSH 插件体系」——无调试端口、无 app 改写，
安装即组合，卸载即还原。

**状态：v0.5.1**（兼容 DSH 0.4.0 及后续版本：`engines.dsh` 改为只限下界，DSH 升级后无需重新发版；0.5.0 移除透出度滑杆回归高透黄金预设，明暗双壳侧栏/会话顶栏毛玻璃与首页/对话双态 Scrim 对齐，修复焦点/明暗兜底色/整图读盘/插件市场穿透缺陷；详见 [CHANGELOG.md](CHANGELOG.md) 与 [docs/PLAN-0.5.md](docs/PLAN-0.5.md)）。

## 功能

| 能力 | 说明 |
|---|---|
| 内置主题 | `gothic-void-crusade`（素材 MIT，见 NOTICE.md） |
| **皮肤市场** | 独立页签，内浏览 [dreamskin.cc/gallery](https://dreamskin.cc/gallery)（推荐/最新/热门/精选、搜索，滚到底自动加载），显示「使用中 / 已导入」角标，点击已导入同版本直接切换，新版本原地更新 |
| ZIP / 文件夹导入 | 兼容 Codex Dream Skin 包（`theme.json` + `background.*`，扁平或单层目录，自动过滤 macOS `__MACOSX/` 与 `._*`）与 zcode-dream-skin 主题包，颜色统一归一 |
| 画布 | `cover` + 显式作者焦点优先（缺省走上游 `analyzeArt` 兴趣中心检测）锚定构图；新图预解码后原子提交（无闪） |
| scrim | 首页高透看图 + 会话页局部托字双态渐变（`:has([data-phase="active"])`，左构图 `fx < 0.42` 自动 `270deg` 镜像），系数 `0.24` |
| 侧栏 | 明暗对称分壳毛玻璃纱（浅壳主题浅调清亮纱 `0.44` 双层≈69% / 暗壳午夜暗调纱 `0.42` 双层≈66%）+ `blur(24px) saturate(1.15)` |
| 语义色与代码托底 | 文字/边框/强调/链接/滚动条按主题调色板重绑（浅色壳 `brand/link` 按 WCAG 相对亮度 `≤ 0.045` 封顶）；代码块与行内代码稳底托护 |
| 明暗双壳 | 跟随 DSH 外观偏好，响应式根兜底色、会话顶栏毛玻璃、Scrim 与侧栏自动切换；切换主题即重绑覆盖层 |
| 设置与插件市场保留官方 | 材质半透明只作用于 `#root`（设置面板/菜单 portal 在外保持官方不透明）；`#root` 内的右栏、插件管理与插件市场恢复官方不透明实底 |
| 完整还原 | 选「官方默认」或禁用插件 = 移除覆盖层、清空画布变量、撤滤镜，零残留 |

## 工作原理（一句话版）

浏览器插件包经 DSH client-modules 加载：Host 半侧发内置图（immutable 路由）并代理
dreamskin.cc（列表/缩略图/下载，浏览器 CORS 不放行本机），`ctx.theme.overrideTokens`
覆盖层按明/暗双值重绑语义 token，插件样式表挂 scrim 骨架与侧栏滤镜，
volatile Config `theme` 字段经官方 settings 边界持久化（`visibility` 与 `bgPosX` 保留作历史配置兼容并忽略其值）。
详见 [docs/DESIGN.md](docs/DESIGN.md) 与 [docs/capabilities.md](docs/capabilities.md)。

## 安装

- **本地目录**（开发）：DSH 中 `plugin_manager install_bundle <本仓库绝对路径>`（link 形态）。
- **npm**：`dsh-dream-skin-gallery@0.5.1` —— DSH 中 `install_bundle dsh-dream-skin-gallery`，或 `dsh plugin add dsh-dream-skin-gallery@0.5.1`（24 小时内的新版本需写明版本号 `@0.5.1`）。注意 npm 上同名的 `dsh-dream-skin` 是另一个换肤插件，不是本包。
- **宿主版本**：`engines.dsh: ">=0.3.0-rc.2"`，只限下界——DSH 升级后不需要重新发版（DSH 判定范围带
  `includePrerelease`，只限下界即接受之后所有版本）。DSH 升级后的自检步骤见 [docs/TROUBLESHOOTING.md §10](docs/TROUBLESHOOTING.md)。
- **tarball**：`npm pack` → `install_bundle <tarball 路径>`。
- 依赖由宿主解析：`@deepseek-ai/schemastery` / `react` 为 **peerDependencies**（切勿改回
  `dependencies`——会在 profile 内装第二份 schemastery 导致设置命名空间消失，即 0.3.0 的 P0）。
- 若同一宿主进程里曾以 **link 形态**装过本包、再改为 tarball 安装，需重启一次 DSH
  （宿主 HMR 对曾 link 的包名保留「→ 仓库路径」的模块映射；干净进程无此问题）。

## 构建 / 验证 / 真机探针

```bash
npm run build     # lib/{index.js,client.js,assets/}
npm run verify    # 构建 + 8 守卫 + 冒烟（一条命令全检）
npm run routes    # 重新生成 docs/ROUTE-INDEX.md（新增路由后必跑）

# 真机（宿主已安装本插件；端口见 GUI URL）
node scripts/dsh-api.mjs <port> /api/dsh-dream-skin-gallery/list          # 已认证 API 探针
node scripts/shot.mjs <port> /tmp/shot.png --theme gothic-void-crusade   # E2E 截图 + 画布探针
```

`shot.mjs` 用本机 Edge/Chrome headless（CDP），经 `window.__dsb__.setTheme()` 走真实写路径；
支持 `--eval`/`--post-eval`（任意 JS）、`--upload "<input 选择器>=<文件>"`（ZIP 导入 E2E）、
`--theme off`（还原验证）。详见 [scripts/README.md](scripts/README.md)。

## 文档

| 文件 | 内容 |
|---|---|
| [docs/PLAN-0.5.md](docs/PLAN-0.5.md) | 0.5.0 改造方案：去滑杆高透黄金预设、缺陷修复与体验升级 |
| [docs/PLAN-0.4.md](docs/PLAN-0.4.md) | 0.4 冲刺计划：DoD 验收表（含实测证据）、关键事实、进度日志 |
| [docs/DESIGN.md](docs/DESIGN.md) | 设计文档：架构、主题管线、token 映射、里程碑、风险 |
| [docs/M3-DESIGN.md](docs/M3-DESIGN.md) | 工程化加固（守卫/模块化/分发）与 P0 已知问题的根因记录 |
| [docs/capabilities.md](docs/capabilities.md) | DSH 插件能力调研（证据链 + 出处） |
| [docs/token-map.md](docs/token-map.md) | 114 个 `--dsw-alias-*` token 清单与映射处置 |
| [docs/ROUTE-INDEX.md](docs/ROUTE-INDEX.md) | 宿主 HTTP 路由表（生成物，禁止手编） |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | 故障排查：症状 → 原因 → 处理，附维护者判据 |
| [docs/INTERFACES.md](docs/INTERFACES.md) | 依赖的宿主接口清单（锚点 / token / 设置通道 / 槽）与升级核对方法 |

## 里程碑

- **M0** ✅ 仓库 + 设计
- **M1** ✅ 最小验证：单主题真机跑通「挂载 → 生效 → off 完整还原」
- **M2** ✅ 构建管线 + 主题移植 + 设置行切换 + 面板
- **M3** ✅ 守卫测试族 + 模块化源码 + 分发就绪
- **0.4** ✅ P0 修复 + DreamSkin.cc 市场 + 侧栏毛玻璃 + E2E 工具链
- **0.5** ✅ 去滑杆高透黄金预设 + 明暗双壳毛玻璃对齐 + 市场角标与工程加固

## License

MIT。背景图素材归属见 [NOTICE.md](NOTICE.md)。DreamSkin.cc 市场皮肤的版权归各自作者，
每张皮肤的 `license` 随导入写入 `skin.json`（面板卡片显示作者与许可）。
