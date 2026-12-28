/**
 * semver-lite — 最小 SemVer 范围求值器，只复刻 DSH 判定插件兼容性时的语义。
 *
 * DSH 的判定（@deepseek-ai/dsh-app-boot，0.4.0-rc.1 的 lib/index.js）：
 *   range.trim() !== "" && semver.satisfies(runtimeVersion, range, { includePrerelease: true })
 * 仓库没有 semver 依赖，也不该为一个守卫引入运行时依赖，所以这里自带一份。实现逐条对照 DSH 内置的
 * semver 7.8.6 源码（classes/range.js：replaceTilde / replaceCaret / replaceXRange / hyphenReplace 的
 * includePrerelease 分支），要点：
 *   - 预发布版按普通版本参与比较，不再要求「与范围里某个比较器同一版本号」。于是只限下界的范围
 *     （如 `>=0.3.0-rc.2`）接受之后的所有版本，包括 `0.5.0-alpha.1` 这类预发布版；
 *   - `~`、`^`、x 范围和连字符范围的下界补 `-0`（最低的预发布值），上界用 `<X-0` 排除下一档的预发布版；
 *   - `<=1.2.x` 折成 `<1.3.0-0`、`>1.2.x` 折成 `>=1.3.0-0` 等折叠规则同源码。
 * 不实现 loose 模式和连字符范围之外的空格写法；不认识的语法抛 RangeSyntaxError 而不是猜。
 * 正确性由 verify-package 的 J7 用 DSH 内置 semver 生成的标准答案表驱动校验。
 */
const NUM = "(?:0|[1-9]\\d*)";
const ID = "(?:\\d+|\\d*[A-Za-z-][0-9A-Za-z-]*)";
const BUILD = "(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?";
// 完整版本：主次修订必须齐全
const FULL_RE = new RegExp(`^[v=\\s]*(${NUM})\\.(${NUM})\\.(${NUM})(?:-(${ID}(?:\\.${ID})*))?${BUILD}$`);
// 版本片段：允许 x / X / * 占位（次版本缺省时修订也必须缺省）
const PARTIAL_RE = new RegExp(`^[v=\\s]*(\\d+|[xX*])(?:\\.(\\d+|[xX*])(?:\\.(\\d+|[xX*])(?:-(${ID}(?:\\.${ID})*))?${BUILD})?)?$`);
const HYPHEN_RE = /^(\S+)\s+-\s+(\S+)$/;
const COMPARATOR_RE = /^(<=|>=|<|>|=|~>|~|\^)?\s*(.*)$/s;
const isX = (s) => s === undefined || s === "x" || s === "X" || s === "*";

export class RangeSyntaxError extends Error {}

/** 解析完整版本；构建元数据不参与比较。 */
export function parseVersion(s) {
	const m = typeof s === "string" ? s.match(FULL_RE) : null;
	if (!m) throw new RangeSyntaxError(`不是合法的语义化版本: ${JSON.stringify(s)}`);
	return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split(".") : [] };
}

/** SemVer 2.0 优先级比较；返回 -1 / 0 / 1。 */
export function compare(a, b) {
	for (const k of ["major", "minor", "patch"]) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
	const pa = a.pre, pb = b.pre;
	if (!pa.length || !pb.length) return pb.length - pa.length; // 没有预发布的版本更高
	for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
		const x = pa[i], y = pb[i];
		if (x === undefined) return -1; // 字段少的一方更低
		if (y === undefined) return 1;
		const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
		if (xn && yn) {
			if (x !== y) return +x < +y ? -1 : 1;
		} else if (xn !== yn) return xn ? -1 : 1; // 纯数字标识低于字母数字标识
		else if (x !== y) return x < y ? -1 : 1;
	} // 按 ASCII 序比较字母数字标识
	return 0;
}

const ANY = { any: true };
const cmp = (op, ver) => ({ op, ver: parseVersion(ver) });
const ge = (ver) => cmp(">=", ver);
const lt = (ver) => cmp("<", ver);
const withPre = (t) => `${t.M}.${t.m}.${t.p}${t.pr ? `-${t.pr}` : ""}`;

function testComparator(c, v) {
	if (c.any) return true;
	const r = compare(v, c.ver);
	switch (c.op) {
		case ">=": return r >= 0;
		case ">": return r > 0;
		case "<=": return r <= 0;
		case "<": return r < 0;
		case "=": return r === 0;
		default: throw new RangeSyntaxError(`未知运算符 ${c.op}`);
	}
}

function parsePartial(s) {
	const m = s.match(PARTIAL_RE);
	if (!m) throw new RangeSyntaxError(`不是合法的版本片段: ${JSON.stringify(s)}`);
	const [, M, mi, p, pr] = m;
	// 高位是占位而低位不是（如 1.x.3）：node-semver 原样留给比较器解析并报错，这里同样拒绝
	if ((isX(M) && (!isX(mi) || !isX(p))) || (isX(mi) && !isX(p))) {
		throw new RangeSyntaxError(`占位符只能从低位往高位连续出现: ${JSON.stringify(s)}`);
	}
	return { M, m: mi, p, pr };
}

// ~M.m.p → >=M.m.p <M.(m+1).0-0（includePrerelease：下界补 -0）
function tilde(t) {
	const { M, m, p, pr } = t;
	if (isX(M)) return [];
	if (isX(m)) return [ge(`${M}.0.0-0`), lt(`${+M + 1}.0.0-0`)];
	if (isX(p)) return [ge(`${M}.${m}.0-0`), lt(`${M}.${+m + 1}.0-0`)];
	return [ge(withPre(t)), lt(`${M}.${+m + 1}.0-0`)];
}

// ^：最左非零位不变；0.0.x 只允许修订位变化
function caret(t) {
	const { M, m, p, pr } = t;
	if (isX(M)) return [];
	if (isX(m)) return [ge(`${M}.0.0-0`), lt(`${+M + 1}.0.0-0`)];
	if (isX(p)) {
		return M === "0"
			? [ge(`${M}.${m}.0-0`), lt(`${M}.${+m + 1}.0-0`)]
			: [ge(`${M}.${m}.0-0`), lt(`${+M + 1}.0.0-0`)];
	}
	const lower = ge(withPre(t));
	if (M !== "0") return [lower, lt(`${+M + 1}.0.0-0`)];
	if (m !== "0") return [lower, lt(`${M}.${+m + 1}.0-0`)];
	return [lower, lt(`${M}.${m}.${+p + 1}-0`)];
}

// x 范围（可带比较符）：>1.2.x → >=1.3.0-0；<=1.2.x → <1.3.0-0；<1.2.x → <1.2.0-0；>=1.2.x → >=1.2.0-0
function xrange(t, gtlt) {
	let { M, m, p } = t;
	const { pr } = t;
	const xM = isX(M), xm = xM || isX(m), anyX = xm || isX(p);
	if (gtlt === "=" && anyX) gtlt = "";
	if (xM) return gtlt === ">" || gtlt === "<" ? [lt("0.0.0-0")] : [ANY];
	if (gtlt && anyX) {
		if (gtlt === ">") {
			if (xm) { M = +M + 1; m = 0; } else m = +m + 1;
			return [cmp(">=", `${M}.${m}.0-0`)];
		}
		if (gtlt === "<=") {
			if (xm) M = +M + 1; else m = +m + 1;
			return [cmp("<", `${M}.${m}.0-0`)];
		}
		return [cmp(gtlt, `${M}.${xm ? 0 : m}.0-0`)];
	}
	if (xm) return [ge(`${M}.0.0-0`), lt(`${+M + 1}.0.0-0`)];
	if (anyX) return [ge(`${M}.${m}.0-0`), lt(`${M}.${+m + 1}.0-0`)];
	return [cmp(gtlt || "=", withPre(t))];
}

// A - B：下界补 -0；上界带预发布用 <=，否则 <B.修订+1-0
function hyphen(from, to) {
	const f = parsePartial(from), t = parsePartial(to);
	let lower;
	if (isX(f.M)) lower = null;
	else if (isX(f.m)) lower = ge(`${f.M}.0.0-0`);
	else if (isX(f.p)) lower = ge(`${f.M}.${f.m}.0-0`);
	else lower = ge(f.pr ? withPre(f) : `${f.M}.${f.m}.${f.p}-0`);
	let upper;
	if (isX(t.M)) upper = null;
	else if (isX(t.m)) upper = lt(`${+t.M + 1}.0.0-0`);
	else if (isX(t.p)) upper = lt(`${t.M}.${+t.m + 1}.0-0`);
	else if (t.pr) upper = cmp("<=", withPre(t));
	else upper = lt(`${t.M}.${t.m}.${+t.p + 1}-0`);
	return [lower, upper].filter(Boolean);
}

function parseComparatorToken(token) {
	const m = token.match(COMPARATOR_RE);
	const gtlt = m[1] ?? "";
	const body = m[2].trim();
	// `*` / 空表示任意版本；带 > 或 < 时表示不匹配任何版本
	if (body === "" || body === "*") return gtlt === ">" || gtlt === "<" ? [lt("0.0.0-0")] : [ANY];
	const t = parsePartial(body);
	if (gtlt === "^") return caret(t);
	if (gtlt === "~" || gtlt === "~>") return tilde(t);
	return xrange(t, gtlt);
}

// 一个 `||` 分支 → 与关系（AND）的比较器列表；空分支等于任意版本
function parseAlternative(text) {
	const s = text.trim();
	const h = s.match(HYPHEN_RE);
	if (h) return hyphen(h[1], h[2]);
	return s.split(/\s+/).filter(Boolean).flatMap(parseComparatorToken);
}

/**
 * 按 DSH 的判定方式求值：`semver.satisfies(version, range, { includePrerelease: true })`。
 * 版本或范围语法不合法时抛 RangeSyntaxError（空范围不特殊处理，由调用方先拒绝）。
 */
export function satisfies(version, range) {
	const v = parseVersion(version);
	if (typeof range !== "string") throw new RangeSyntaxError("范围必须是字符串");
	return range.split(/\s*\|\|\s*/).some((alt) => {
	const comps = alt.trim() === "" ? [] : parseAlternative(alt);
	return comps.every((c) => testComparator(c, v));
	});
}

/** 范围是否可解析（不判断是否有意义；空范围在这里等于任意版本，调用方按需另行拒绝）。 */
export function validRange(range) {
	try {
		satisfies("0.0.0", range);
		return true;
	} catch (e) {
		if (e instanceof RangeSyntaxError) return false;
		throw e;
	}
}
