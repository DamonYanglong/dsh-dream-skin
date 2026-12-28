#!/usr/bin/env node
/**
 * verify-package — 发布物守卫（M3-DESIGN J6 / host-plugin 清单）。
 *
 * `npm pack --dry-run` 文件清单 ⊆ files 白名单；exports 四项齐全；
 * engines.dsh 存在且按 DSH 的判定方式覆盖预期版本（J7）；icon/locale/detail/changelog 齐备。
 * 违规输出 [V6] exit 1。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { satisfies, validRange } from "./semver-lite.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const errors = [];
const pass = (msg) => console.log(`  PASS ${msg}`);

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

// files 白名单（J6：白名单制，越界文件拒绝）
const ALLOWED = new Set(["lib", "LICENSE", "cordis.patch.yml", "README.md", "NOTICE.md", "locale", "icon.svg", "CHANGELOG.md", "plugin-detail.zh.md", "plugin-detail.en.md", "themes", "package.json"]);
const dry = execFileSync("npm", ["pack", "--dry-run", "--json"], { cwd: root, encoding: "utf8" });
const packed = JSON.parse(dry).flatMap((p) => p.files ?? []).map((f) => f.path ?? f);
const offenders = [...new Set(packed.map((p) => String(p).split("/")[0]).filter((top) => !ALLOWED.has(top) && !top.startsWith("lib") && !top.startsWith("themes") && !top.startsWith("locale")))].filter((t) => t !== "npm");
if (offenders.length > 0) errors.push(`J6 越界顶层文件: ${offenders.join(", ")}`);
else pass(`J6 文件清单 ⊆ 白名单（${packed.length} 项）`);

// exports 四项（host-plugin 契约：. / ./client / ./locale/*.json / ./icon）
for (const key of [".", "./client", "./assets/*", "./package.json"]) {
  if (!pkg.exports?.[key]) errors.push(`exports 缺 ${key}`);
}
if (!errors.some((e) => e.startsWith("exports"))) pass("exports 契约齐全");

// 引擎约束
const enginesRange = pkg.engines?.dsh;
if (enginesRange === undefined && !pkg.dependencies?.["@deepseek-ai/dsh"]) {
  // link 包形态：dsh 字段非硬性（分发包标 engines.dsh；dev link 免）
  if (!pkg.private) errors.push("发布包缺 engines.dsh 版本约束");
  else pass("dev link 包（engines 免检，发布前取消 private）");
} else {
  // ── J7：engines.dsh 的语义（2026-12-28）──
  // 背景：DSH 升到 0.4.0-rc.1 后，已发布的 0.4.0–0.5.0 全部被判 incompatible-version——范围
  // `^0.3.0-rc.2` 的上界是 <0.4.0。DSH 判定范围用 semver 的 includePrerelease 选项，和 npm 命令行
  // 的默认规则不同：只限下界的范围会接受之后所有版本（含预发布版）。所以本仓库的策略是只限下界，
  // 不设上界——以后 DSH 升级不需要重新发插件；代价是宿主若真的破坏了兼容，插件不会被干净拒绝，
  // 靠 E2E 回归兜底（见 docs/TROUBLESHOOTING.md §10）。
  // 三层检查：① 求值器先对标准答案表；② 声明对策略表；③ 设了 DSH_INSTALL_DIR 的机器上核对正在运行的宿主。
  const refVersions = ["0.2.9", "0.3.0-0", "0.3.0-rc.1", "0.3.0-rc.2", "0.3.0-rc.2+build.5", "0.3.0-rc.10", "0.3.0-rc.4", "0.3.0", "0.3.9", "0.4.0-0", "0.4.0-alpha.1", "0.4.0-rc.1", "0.4.0", "0.4.9", "0.5.0-alpha.1", "0.5.0", "0.0.3-beta", "0.0.3", "0.0.4-0", "0.0.4", "0.1.0-0", "0.1.0", "1.0.0-rc.1", "1.0.0", "1.2.0-0", "1.2.2", "1.2.3-rc.1", "1.2.3-beta.2", "1.2.3", "1.2.9", "1.3.0-0", "1.3.0", "2.0.0-0", "2.0.0", "2.3.4", "2.3.5", "2.4.0-0", "2.4.0", "3.0.0-0", "3.0.0"];
  // 标准答案：由 DSH 内置的 semver 7.8.6 以 includePrerelease 对每个范围求出「接受的版本」
  //（2026-12-28 生成）。求值器是仓库自带的，它自己出错会把声明的问题掩盖掉，所以先对表。
  const refRangeAccepts = [
    [">=0.3.0-rc.2", "0.3.0-rc.2 0.3.0-rc.2+build.5 0.3.0-rc.10 0.3.0-rc.4 0.3.0 0.3.9 0.4.0-0 0.4.0-alpha.1 0.4.0-rc.1 0.4.0 0.4.9 0.5.0-alpha.1 0.5.0 1.0.0-rc.1 1.0.0 1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0 2.0.0-0 2.0.0 2.3.4 2.3.5 2.4.0-0 2.4.0 3.0.0-0 3.0.0"],
    ["^0.3.0-rc.2", "0.3.0-rc.2 0.3.0-rc.2+build.5 0.3.0-rc.10 0.3.0-rc.4 0.3.0 0.3.9"],
    ["^0.4.0-rc.1", "0.4.0-rc.1 0.4.0 0.4.9"],
    ["^0.0.3-beta", "0.0.3-beta 0.0.3"],
    ["^0.0", "0.0.3-beta 0.0.3 0.0.4-0 0.0.4"],
    ["^0.x", "0.2.9 0.3.0-0 0.3.0-rc.1 0.3.0-rc.2 0.3.0-rc.2+build.5 0.3.0-rc.10 0.3.0-rc.4 0.3.0 0.3.9 0.4.0-0 0.4.0-alpha.1 0.4.0-rc.1 0.4.0 0.4.9 0.5.0-alpha.1 0.5.0 0.0.3-beta 0.0.3 0.0.4-0 0.0.4 0.1.0-0 0.1.0"],
    ["~1.2.3-rc.1", "1.2.3-rc.1 1.2.3 1.2.9"],
    ["~1.2", "1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9"],
    ["~1", "1.0.0-rc.1 1.0.0 1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0"],
    ["1.2.x", "1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9"],
    ["1.x", "1.0.0-rc.1 1.0.0 1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0"],
    ["*", "0.2.9 0.3.0-0 0.3.0-rc.1 0.3.0-rc.2 0.3.0-rc.2+build.5 0.3.0-rc.10 0.3.0-rc.4 0.3.0 0.3.9 0.4.0-0 0.4.0-alpha.1 0.4.0-rc.1 0.4.0 0.4.9 0.5.0-alpha.1 0.5.0 0.0.3-beta 0.0.3 0.0.4-0 0.0.4 0.1.0-0 0.1.0 1.0.0-rc.1 1.0.0 1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0 2.0.0-0 2.0.0 2.3.4 2.3.5 2.4.0-0 2.4.0 3.0.0-0 3.0.0"],
    ["1.2.3", "1.2.3"],
    [">=1.2.3 <2.0.0-0", "1.2.3 1.2.9 1.3.0-0 1.3.0"],
    ["1.2.3 - 2.3", "1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0 2.0.0-0 2.0.0 2.3.4 2.3.5"],
    ["1.2.3 - 2.3.4", "1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0 2.0.0-0 2.0.0 2.3.4"],
    ["1.2 - 2", "1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0 2.0.0-0 2.0.0 2.3.4 2.3.5 2.4.0-0 2.4.0"],
    [">1.2.x", "1.3.0-0 1.3.0 2.0.0-0 2.0.0 2.3.4 2.3.5 2.4.0-0 2.4.0 3.0.0-0 3.0.0"],
    ["<=1.2.x", "0.2.9 0.3.0-0 0.3.0-rc.1 0.3.0-rc.2 0.3.0-rc.2+build.5 0.3.0-rc.10 0.3.0-rc.4 0.3.0 0.3.9 0.4.0-0 0.4.0-alpha.1 0.4.0-rc.1 0.4.0 0.4.9 0.5.0-alpha.1 0.5.0 0.0.3-beta 0.0.3 0.0.4-0 0.0.4 0.1.0-0 0.1.0 1.0.0-rc.1 1.0.0 1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9"],
    ["<1.2.x", "0.2.9 0.3.0-0 0.3.0-rc.1 0.3.0-rc.2 0.3.0-rc.2+build.5 0.3.0-rc.10 0.3.0-rc.4 0.3.0 0.3.9 0.4.0-0 0.4.0-alpha.1 0.4.0-rc.1 0.4.0 0.4.9 0.5.0-alpha.1 0.5.0 0.0.3-beta 0.0.3 0.0.4-0 0.0.4 0.1.0-0 0.1.0 1.0.0-rc.1 1.0.0"],
    [">=1.2.x", "1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0 2.0.0-0 2.0.0 2.3.4 2.3.5 2.4.0-0 2.4.0 3.0.0-0 3.0.0"],
    [">=0.3.0-rc.2 || <0.3.0-0", "0.2.9 0.3.0-rc.2 0.3.0-rc.2+build.5 0.3.0-rc.10 0.3.0-rc.4 0.3.0 0.3.9 0.4.0-0 0.4.0-alpha.1 0.4.0-rc.1 0.4.0 0.4.9 0.5.0-alpha.1 0.5.0 0.0.3-beta 0.0.3 0.0.4-0 0.0.4 0.1.0-0 0.1.0 1.0.0-rc.1 1.0.0 1.2.0-0 1.2.2 1.2.3-rc.1 1.2.3-beta.2 1.2.3 1.2.9 1.3.0-0 1.3.0 2.0.0-0 2.0.0 2.3.4 2.3.5 2.4.0-0 2.4.0 3.0.0-0 3.0.0"],
    ["<0.0.0", ""],
  ];
  const evaluatorDrift = [];
  for (const [range, accepted] of refRangeAccepts) {
    const expected = new Set(accepted.split(" ").filter(Boolean));
    for (const v of refVersions) {
      let actual;
      try { actual = satisfies(v, range); } catch (e) { actual = `抛错(${e.message})`; }
      if (actual !== expected.has(v)) evaluatorDrift.push(`${range} × ${v}: 应为 ${expected.has(v)}，实得 ${actual}`);
    }
  }
  if (evaluatorDrift.length > 0) errors.push(`J7 semver-lite 与 semver 7.8.6（includePrerelease）不一致 ${evaluatorDrift.length} 处: ${evaluatorDrift.slice(0, 3).join("；")}`);
  else pass(`J7 求值器自检：${refRangeAccepts.length} 个范围 × ${refVersions.length} 个版本与 semver 7.8.6（includePrerelease）一致`);

  // 策略表：声明必须接受的（下界、修复起因的宿主、之后的正式版与预发布版）与必须拒绝的更早版本
  const mustAccept = ["0.3.0-rc.2", "0.3.0-rc.4", "0.4.0-rc.1", "0.4.0", "0.4.9", "0.5.0-alpha.1", "0.5.0", "1.0.0-rc.1", "1.0.0", "2.0.0", "99.0.0-beta.1"];
  const mustReject = ["0.2.9", "0.3.0-0", "0.3.0-rc.1", "0.3.0-alpha.1"];
  if (typeof enginesRange !== "string" || enginesRange.trim() === "") errors.push(`J7 engines.dsh 必须是非空字符串（空范围被 DSH 视为拒绝所有版本），现为 ${JSON.stringify(enginesRange)}`);
  else if (!validRange(enginesRange)) errors.push(`J7 engines.dsh 不是合法的范围: ${JSON.stringify(enginesRange)}`);
  else {
    const rejected = mustAccept.filter((v) => !satisfies(v, enginesRange));
    const accepted = mustReject.filter((v) => satisfies(v, enginesRange));
    if (rejected.length > 0) errors.push(`J7 engines.dsh ${JSON.stringify(enginesRange)} 拒绝了必须接受的版本: ${rejected.join(", ")}`);
    if (accepted.length > 0) errors.push(`J7 engines.dsh ${JSON.stringify(enginesRange)} 接受了必须拒绝的版本: ${accepted.join(", ")}`);
    if (rejected.length === 0 && accepted.length === 0) pass(`J7 engines.dsh ${JSON.stringify(enginesRange)}：接受 ${mustAccept.length} 个（含后续版本的预发布与正式版）、拒绝 ${mustReject.length} 个`);
    // 本机宿主：DSH_INSTALL_DIR 由 DSH 会话注入，指向 CLI 包目录。升级 DSH 后跑一次 verify 即可知道
    // 声明是否仍覆盖正在运行的版本；没设这个变量的环境（如 CI）跳过。
    const installDir = process.env.DSH_INSTALL_DIR;
    let runtime = null;
    if (installDir) {
      try {
        let manifest;
        try {
          manifest = readFileSync(join(installDir, "package.json"), "utf8");
        } catch (e) {
          // 桌面版的 CLI 包在 app.asar 归档里，普通 node 的 fs 读不进去（ENOTDIR）；Electron 自带的 node 可以，
          // 其可执行文件由 DSH 会话一并注入为 DSH_NODE_EXECUTABLE。两者都没有时按未设置处理。
          if (e.code !== "ENOTDIR" || !process.env.DSH_NODE_EXECUTABLE) throw e;
          manifest = execFileSync(process.env.DSH_NODE_EXECUTABLE, ["-e", "process.stdout.write(require('node:fs').readFileSync(process.argv[1], 'utf8'))", join(installDir, "package.json")], { encoding: "utf8", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: ["ignore", "pipe", "ignore"] });
        }
        const d = JSON.parse(manifest);
        if (d.name === "@deepseek-ai/dsh" && typeof d.version === "string") runtime = d.version;
      } catch { /* 目录不可读或不是 CLI 包：按未设置处理 */ }
    }
    if (runtime === null) console.log(`  NOTE J7 未做本机宿主核对（DSH_INSTALL_DIR 未设置或不指向 @deepseek-ai/dsh）`);
    else if (satisfies(runtime, enginesRange)) pass(`J7 本机运行的 DSH ${runtime} 在 engines.dsh 范围内`);
    else errors.push(`J7 engines.dsh ${JSON.stringify(enginesRange)} 拒绝了本机运行的 DSH ${runtime}（${installDir}）：插件会被判 incompatible-version`);
  }
}

// 分发物
for (const f of ["icon.svg", "CHANGELOG.md", "plugin-detail.zh.md", "plugin-detail.en.md"]) {
  if (!existsSync(join(root, f))) errors.push(`分发物缺 ${f}`);
}
for (const code of ["zh", "en", "ja", "ko", "de", "fr", "es", "pt"]) {
  if (!existsSync(join(root, "locale", `${code}.json`))) errors.push(`locale 缺 ${code}.json`);
}
if (!errors.some((e) => e.startsWith("分发物") || e.startsWith("locale"))) pass("icon/CHANGELOG/detail/8语 locale 齐备");

if (errors.length > 0) {
  for (const e of errors) console.error(`[V6] verify-package: ${e}`);
  process.exit(1);
}
console.log("verify-package: OK");
