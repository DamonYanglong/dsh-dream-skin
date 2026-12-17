#!/usr/bin/env node
/**
 * dsh-dream-skin-gallery · 已认证 API 探针（测试/守卫用，零依赖）。
 *
 * 宿主 webServer 要求 HMAC 签名 cookie（dsh-host-authentication-token）：
 *   cookieName = "dsh-auth-" + b64url(sha256("127.0.0.1:<port>"))
 *   cookie     = "v1." + b64url(json{version:1,authority,issuedAt,expiresAt}) + "." + b64url(hmacSha256(secret, body))
 * secret 取自 ~/.dsh/.credentials.yaml 的 client-connection/browser-session 记录。
 *
 * CLI：node scripts/dsh-api.mjs <port> <path> [method] [jsonBody]
 *   例：node scripts/dsh-api.mjs 49237 /api/dsh-dream-skin-gallery/list
 * 模块：import { dshFetch } from "./dsh-api.mjs" → dshFetch(port, path, init)
 */
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const b64url = (buf) => buf.toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");

/** 读取全部 browser-session secret（base64url），按出现序返回 Buffer 列表。 */
export function readSessionSecrets() {
	const path = join(homedir(), ".dsh", ".credentials.yaml");
	let text = "";
	try { text = readFileSync(path, "utf8"); } catch { return []; }
	const out = [];
	const re = /client-connection\/browser-session:\s*\n\s*kind:\s*grant\s*\n\s*payload:\s*\n\s*version:\s*1\s*\n\s*secret:\s*(\S+)/g;
	let m;
	while ((m = re.exec(text)) !== null) {
		try { out.push(Buffer.from(m[1].replaceAll("-", "+").replaceAll("_", "/"), "base64")); } catch { /* skip */ }
	}
	return out;
}

/** 生成已签名的 cookie 头值（指定 secret）。 */
export function signCookie(port, secret) {
	const authority = `127.0.0.1:${port}`;
	const issuedAt = Date.now();
	const expiresAt = issuedAt + 30 * 1440 * 60 * 1000;
	const body = b64url(Buffer.from(JSON.stringify({ version: 1, authority, issuedAt, expiresAt }), "utf8"));
	const sig = b64url(createHmac("sha256", secret).update(body).digest());
	const name = "dsh-auth-" + b64url(createHash("sha256").update(authority).digest());
	return `${name}=v1.${body}.${sig}`;
}

/**
 * 已认证 fetch：自动轮试 credentials 里的全部 browser-session secret，首个 2xx/3xx/4xx（非 401）即返回。
 * @param port 宿主 web 端口
 * @param path 以 / 开头的路径
 * @param init fetch init（method/body/headers）
 */
export async function dshFetch(port, path, init = {}) {
	const secrets = readSessionSecrets();
	if (secrets.length === 0) throw new Error("no client-connection/browser-session secret in ~/.dsh/.credentials.yaml");
	let last;
	for (const secret of secrets) {
		const cookie = signCookie(port, secret);
		const response = await fetch(`http://127.0.0.1:${port}${path}`, {
			...init,
			headers: { ...(init.headers ?? {}), cookie },
		});
		if (response.status !== 401) return response;
		last = response;
	}
	return last;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
	const [port, path, method = "GET", jsonBody] = process.argv.slice(2);
	if (!port || !path) {
		console.error("usage: node scripts/dsh-api.mjs <port> <path> [method] [jsonBody]");
		process.exit(2);
	}
	const init = { method };
	if (jsonBody !== undefined) {
		init.body = jsonBody;
		init.headers = { "content-type": "application/json" };
	}
	const res = await dshFetch(port, path, init);
	const text = await res.text();
	console.log(res.status, text.slice(0, 4000));
	process.exit(res.ok ? 0 : 1);
}
