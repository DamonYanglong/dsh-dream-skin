# Changelog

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
