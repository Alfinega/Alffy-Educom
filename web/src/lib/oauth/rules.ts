import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { SCOPE_IDS, type ApiScope } from "../api-scopes";

/* OAuth sign-in for AI agents connecting to the MCP server (C-EDU-107). Pure parts, unit-tested: signed tokens, PKCE, redirect
   addresses and scopes. EDUCOM keeps no OAuth tables: a client's registration and each authorisation code are signed with the
   server's secret, a code is single-use (rate_limits), and the access token handed out is an ordinary EDUCOM API key. */

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const keyFor = (secret: string, label: string) => createHash("sha256").update(`${secret}:${label}`).digest();

/** A signed, expiring token: base64url(JSON).base64url(HMAC). */
export function seal(payload: object, secret: string, label: string, ttlSec: number, now = Date.now()) {
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(now / 1000) + ttlSec }));
  return `${body}.${b64(createHmac("sha256", keyFor(secret, label)).update(body).digest())}`;
}
export function unseal<T>(token: string, secret: string, label: string, now = Date.now()): T | null {
  const [body, sig] = String(token ?? "").split(".");
  if (!body || !sig) return null;
  const want = createHmac("sha256", keyFor(secret, label)).update(body).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & { exp?: number };
    return p.exp && p.exp * 1000 > now ? p : null;
  } catch { return null; }
}

/** PKCE (S256 only): the verifier must hash to the challenge the client sent with the authorisation request. */
export function pkceOk(verifier: string, challenge: string) {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier ?? "") || !challenge) return false;
  return b64(createHash("sha256").update(verifier).digest()) === challenge;
}

/** The sign-in is for Claude only (D-EDU-143): people can only be sent back to Claude's own sites, over https, with no fragment. */
export const CLAUDE_HOSTS = ["claude.ai", "claude.com"];
export function redirectOk(uri: string) {
  try {
    const u = new URL(uri);
    if (u.hash || u.username || u.password || u.port) return false;
    return u.protocol === "https:" && CLAUDE_HOSTS.includes(u.hostname);
  } catch { return false; }
}

/** The API scopes asked for in a space-separated OAuth scope string; unknown words are dropped. */
export const parseScopes = (raw: string | null | undefined): ApiScope[] =>
  [...new Set(String(raw ?? "").split(/[\s,]+/).filter((x): x is ApiScope => (SCOPE_IDS as string[]).includes(x)))];

/** Labels for signed tokens, so one kind can never be passed off as another. */
export const LABEL = { client: "oauth-client", request: "oauth-request", code: "oauth-code" } as const;
export const CODE_TTL = 300;
export const TOKEN_DAYS = 90;
