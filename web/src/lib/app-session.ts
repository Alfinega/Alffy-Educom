import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/** Session cookie helpers for the app API (no server-only imports, so tests can use them). */

/** Keeps only Better Auth's EDUCOM cookies, as "name=value; name=value". */
export function sessionCookies(setCookies: string[], previous = "") {
  const jar = new Map(previous.split(/;\s*/).filter(Boolean).map((p) => { const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)] as const; }));
  for (const line of setCookies) {
    const pair = line.split(";")[0];
    const i = pair.indexOf("=");
    if (i < 1) continue;
    const name = pair.slice(0, i).trim();
    const value = pair.slice(i + 1).trim();
    if (!name.includes("educom.")) continue;
    // Max-Age=0 or an empty value means Better Auth cleared it.
    if (!value || /max-age=0/i.test(line)) jar.delete(name);
    else jar.set(name, value);
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

export const hasSessionToken = (cookie: string) => /(^|;\s*)(__Secure-)?educom\.session_token=/.test(cookie);
export const hasTwoFactorCookie = (cookie: string) => /(^|;\s*)(__Secure-)?educom\.two_factor=/.test(cookie);

/* ---------- One-time hand-off into the website (for modules the app shows as web pages) ---------- */

const key = (secret = process.env.BETTER_AUTH_SECRET ?? "") => createHash("sha256").update(`${secret}:app-handoff`).digest();

/** Seals the app's session cookies for 60 seconds, so the in-app browser can start signed in. */
export function sealHandoff(cookie: string, to: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify({ cookie, to, exp: Date.now() + 60_000 }), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

export function openHandoff(token: string): { cookie: string; to: string } | null {
  try {
    const raw = Buffer.from(token, "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const v = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8")) as { cookie: string; to: string; exp: number };
    return v.exp > Date.now() ? v : null;
  } catch {
    return null;
  }
}

export const safePath = (to: unknown) => (typeof to === "string" && to.startsWith("/") && !to.startsWith("//") && !to.includes("\\") ? to : "/dashboard");


/** Set when a screen is opened from the EDUCOM app: pages then show without the website's own menus. */
export const APP_EMBED_COOKIE = "educom_app";
