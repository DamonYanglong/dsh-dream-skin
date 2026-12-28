# market — 发布与收录

| 文件 | 用途 |
|---|---|
| `awesome-dsh-plugin.yml` | **原样**复制为 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 仓库的 `data/plugins/DamonYanglong__dsh-dream-skin.yml` 并开 PR（PR 只加这一个文件；README 由脚本生成勿手编；文件内不能有注释）。该目录既是 dsh-market 的唯一来源，也是 DSH 官方 Discover 的 format-1 索引源。 |
| `entry.json` | 自建 format-1 索引条目草案（备用；上架 awesome-dsh-plugin 后无需自建） |

## 发布步骤（npm → 收录）

1. **npm** ✅ 已发布 https://www.npmjs.com/package/dsh-dream-skin-gallery （v0.4.0，2026-12-18）。后续版本：改 package.json version → `npm pack --dry-run` 核对 → `npm publish --access public`（2FA OTP）。
   发布前在 DSH 会话里跑 `npm run verify`：`verify-package` 的 J7 会核对正在运行的 DSH 版本在 `engines.dsh` 范围内
   （范围只限下界，正常不需要随版本改动；被拒时见 docs/TROUBLESHOOTING.md §10）。
   注意：`dsh plugin add` 不装 24 小时内发布的版本——自测请写版本号 `dsh plugin add dsh-dream-skin-gallery@0.4.0`。
2. **GitHub**：仓库加 topic `dsh-plugin`（收录要求）；打 tag `v0.4.0`。
3. **收录 PR**（✅ 已开：[awesome-dsh-plugin#24068](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24068)，等 CI + 维护者评审）：fork awesome-dsh-plugin → 新建 `data/plugins/DamonYanglong__dsh-dream-skin.yml`（内容 = 本目录 yml）→ PR。CI 自动校验文件名/url/category/描述/仓库年龄；维护者读仓库后合并，通常一天内 dsh-market 与 Discover 即可见。

## 收录门槛对照（2026-12-17 核对）

- `package.json` 声明 `dsh.bundle` ✓（`dsh.client` 同在）；`cordis.patch.yml` 在仓库根 ✓
- 真实可用代码 ✓；仓库满 1 天 ✓（2026-11-16 创建）
- 仓库 topic `dsh-plugin` ✓（2026-12-18 已加）（需 `gh auth login` 后 `gh repo edit DamonYanglong/dsh-dream-skin --add-topic dsh-plugin`，或网页手动添加）
- 描述属实：gallery 一键导入 + sha256 校验、ZIP 导入、毛玻璃侧栏、明暗双壳 ✓（均见 docs/PLAN-0.4.md 实测记录）
