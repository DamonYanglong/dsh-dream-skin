# scripts — 构建与验证

## build.mjs（`pnpm run build` / `npm run build`）

```
themes/<id>/{theme.json, dsw.json, image}
  → 资产：sha1 前 12 位做 revision，lib/assets/<name>-<rev>.<ext>，
          引用编译为 require.asset("plugins/dsh-dream-skin-gallery/assets/…")
          （路径段 encodeURIComponent 后再编码 !'()*）
  → lib/client.js：ModuleLoader factory 形态 bundle
        （src/client/bundle.template.js 注入 CSS/token/资产 URL）
  → lib/index.js：node 半侧原样复制（ESM）
```

零 npm 依赖（node:crypto / node:fs）。token 覆盖层 M1 直接取
`themes/<id>/dsw.json`（显式映射）；M2 的 theme.css 映射推导管线
（build-themes.mjs）在此之上扩展。

## verify 族（`npm run verify`）

一条命令串联：build → verify-skeleton（注释平衡/var 陷阱/透明守卫/右栏材质规则 R1）→ verify-inline（body 背景锚点/html 兜底成对）→ verify-bundle（require 白名单/ModuleLoader 契约）→ verify-routes（ROUTE-INDEX 再生 diff 零）→ verify-structure（模块纪律）→ verify-package（npm-pack 白名单/exports/分发物）→ verify-color（颜色解析与调色板推导的表驱动验证，[V8]）→ smoke-test。

### semver-lite.mjs（verify-package J7 依赖）

最小 SemVer 范围求值器，只复刻 DSH 判定 `engines.dsh` 时的语义（`semver.satisfies(v, range, { includePrerelease: true })`，
逐条对照 DSH 内置 semver 7.8.6 的 `replaceTilde` / `replaceCaret` / `replaceXRange` / `hyphenReplace`）。仓库没有
semver 依赖，也不该为守卫引入。`verify-package` 的 J7 先用它对一张由 DSH 内置 semver 生成的标准答案表自检，再对
`engines.dsh` 跑策略表（只限下界：接受之后的正式版与预发布版，拒绝更早版本），最后核对 `$DSH_INSTALL_DIR` 里
正在运行的 DSH 版本（桌面版 CLI 包在 `app.asar` 内，普通 node 读不到时用 `$DSH_NODE_EXECUTABLE` 兜底）。

## verify-visual.mjs（需本机 GUI）

`node scripts/verify-visual.mjs <port> <secret>` — 自截图管线重拍 6 基线组合（3 主题 × 2 壳），像素 diff 超阈值即 fail。secret 从 `~/.dsh/.credentials.yaml` 的 `client-connection/browser-session` 记录取。

## gen-route-index.mjs（`npm run routes`）

从 lib/index.js 静态提取路由 → 生成 docs/ROUTE-INDEX.md（禁止手编，verify-routes 守卫零 diff）。

## build-themes.mjs

`node scripts/build-themes.mjs <zds-theme-dir> [--write <dsw.json>]` — zds theme.css 色板 → dsw.json（映射表参数化自 gothic 基准，键集契约 16 键）。

## smoke-test.mjs

stub DOM/cordis ctx 加载 `lib/client.js`，验证状态机：
挂载生效 → off 完整还原 → 未知 id 安全退化 → dispose 全清理。
`node scripts/smoke-test.mjs`

## dsh-api.mjs（已认证 API 探针）

宿主 webServer 要求 HMAC 签名 cookie（dsh-host-authentication-token），裸 curl 得 401。
`node scripts/dsh-api.mjs <port> <path> [method] [jsonBody]` 自动从
`~/.dsh/.credentials.yaml` 的 `client-connection/browser-session` 记录取 secret 签 cookie，
逐条轮试。模块导出 `dshFetch(port, path, init)` / `signCookie(port, secret)` 供 shot.mjs 复用。

```
node scripts/dsh-api.mjs 49237 /api/dsh-dream-skin-gallery/list
node scripts/dsh-api.mjs 49237 /api/dsh-dream-skin-gallery/gallery?offset=0
node scripts/dsh-api.mjs 49237 /api/dsh-dream-skin-gallery/gallery-import POST '{"id":"ver_…"}'
```

## shot.mjs（真机 E2E 截图/探针）

`node scripts/shot.mjs <hostPort> <out.png> [选项]` —— 本机 Edge/Chrome headless + CDP：

1. about:blank 建会话 → `Network.setCookie` 种认证 cookie → 导航 GUI → **重新 attach** 会话
   （about:blank → http 触发渲染进程交换，旧 flatten 会话的 DOM agent 不重绑，
   否则 `DOM.setFileInputFiles` 等永远找不到元素）；
2. 等 `window.__dsb__` 注册 → 关掉首启「预览版说明」弹窗；
3. 交互阶段按序：`--eval "<js>"` → `--click "<sel>"` → `--click-text "<文案>"` →
   `--upload "<input 选择器>=<文件路径>"` → `--post-wait <ms>`；
4. `--theme <id>` 经 `window.__dsb__.setTheme()` 走**真实写路径**（configForms → Host →
   profile patch），等到 `data-dsb-theme` 等于目标再截图；
5. `--post-eval` + 画布探针（主题/背景层/兜底色/变量/错误属性）输出 JSON。

模块导出 `withPage(port, fn)`；`fn` 收到 `{ evaluate, navigate, screenshot, upload, browser, session }`。

```
node scripts/shot.mjs 49237 /tmp/a.png --theme gothic-void-crusade
node scripts/shot.mjs 49237 /tmp/b.png --theme off --post-eval "JSON.stringify({vars: document.documentElement.style.length})"
node scripts/shot.mjs 49237 /tmp/c.png --eval "<打开面板的 js>" --upload ".dsb_importButton input[type=file]=/tmp/skin.zip" --post-wait 12000
```

## 本地挂载（M1/M2 开发流程）

**推荐**：`npm run build` 后在 DSH 中 `plugin_manager install_bundle <本仓库绝对路径>`
（link 形态，自动写入 profile 的 package.json 与 bundles 列表）。改代码后 `npm run build`，
再 `set_plugin enabled:true` 触发重组合；client.js 变更经 Client HMR 到达页面。

旧手工流程（备查）：

1. `npm run build`（本包零运行时依赖；`@deepseek-ai/schemastery` 由宿主解析，不要 `npm install` 它）
2. `ln -sfn $PWD ~/.dsh/profiles/<profile>/node_modules/dsh-dream-skin-gallery`
3. profile `package.json`：dependencies 加 `"dsh-dream-skin-gallery": "link:~/<repo 路径>"`
   **且** `dsh.profile.bundles` 加 `"dsh-dream-skin-gallery"`（两处都要——运行时解析表
   只收 installation 闭包 + 选中 bundle 的闭包，仅 symlink 不入表）。
   本包自带 `cordis.patch.yml`（`dsh.bundle.patch`）用 `insert` 提供 Loader 条目。
4. 主题选择写 profile 用户 patch 的 config 覆盖行：
   ```yaml
   - id: dsh-dream-skin-gallery
     name: dsh-dream-skin-gallery
     config:
       theme: gothic-void-crusade   # off = 还原官方外观
   ```
   或直接在设置 → 通用 → 皮肤 行切换（写入走同一条路）。
5. **热更新闭环（dsh-hmr）**：宿主 watch profile patch + manifest（2s 防抖）；
   重组合会热替换链接包的构建产物。改完代码 `npm run build` 后对 patch
   做一次无害编辑（如追加/改写一行注释）触发重组合即可，无需重启或 GUI 操作。
6. 验证：`curl -o /dev/null -w %{http_code}
   http://127.0.0.1:<port>/plugins/dsh-dream-skin-gallery/assets/<emitted>` →
   200（未激活/解析失败均为 404）。
