import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual, hkdfSync } from "node:crypto";

/* RFC 6238 TOTP (SHA-1, 6 digits, 30 s), the format every authenticator app (Google, Microsoft, Authy) reads. */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/=+$/, "").replace(/\s/g, "");
  let bits = 0, value = 0; const out: number[] = [];
  for (const c of clean) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error("Bad base32");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32Encode(randomBytes(20));
export const stepOf = (ms = Date.now()) => Math.floor(ms / 1000 / 30);

export function totp(secret: string, step = stepOf()): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const code = ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString();
  return code.padStart(6, "0");
}

/** Returns the matching time step (±1 step for clock drift), or null. Reject steps at or before `lastStep` to stop replays. */
export function verifyTotp(secret: string, code: string, lastStep: number | null = null, now = Date.now()): number | null {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const cur = stepOf(now);
  for (const st of [cur - 1, cur, cur + 1]) {
    if (lastStep != null && st <= lastStep) continue;
    const a = Buffer.from(totp(secret, st)), b = Buffer.from(c);
    if (timingSafeEqual(a, b)) return st;
  }
  return null;
}

export const otpauthUri = (secret: string, account: string, issuer = "EDUCOM") =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

/* Secrets are stored encrypted with AES-256-GCM. The key comes from MFA_ENCRYPTION_KEY (32 bytes, base64). */
function key(): Buffer {
  const k = process.env.MFA_ENCRYPTION_KEY;
  if (k) {
    const b = Buffer.from(k, "base64");
    if (b.length !== 32) throw new Error("MFA_ENCRYPTION_KEY must be 32 bytes, base64");
    return b;
  }
  if (process.env.NODE_ENV === "production") throw new Error("MFA_ENCRYPTION_KEY is not set");
  return createHash("sha256").update("educom-dev-only-mfa-key").digest();
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function unseal(sealed: string): string {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "v1") throw new Error("Unknown secret format");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
}

/** Ten one-time recovery codes like "k7p2-9xqd". Only their hashes are stored. */
export function recoveryCodes(n = 10): string[] {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: n }, () => {
    const b = randomBytes(8);
    const s = Array.from(b, (x) => abc[x % abc.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}
export const hashCode = (c: string) => createHash("sha256").update(c.trim().toLowerCase()).digest("hex");

/* Other data at rest (chat messages) uses its own key derived from the same master key, so one secret can't open the other. */
const subkey = (purpose: string) => Buffer.from(hkdfSync("sha256", key(), Buffer.alloc(0), `educom:${purpose}:v1`, 32));

export function sealFor(purpose: string, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", subkey(purpose), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["k1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function unsealFor(purpose: string, sealed: string): string {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "k1") throw new Error("Unknown format");
  const d = createDecipheriv("aes-256-gcm", subkey(purpose), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
}
