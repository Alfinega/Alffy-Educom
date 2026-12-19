/*
 * Encrypted chat, key handling (decision D-EDU-029). Runs in the browser and in Node tests; WebCrypto only, no server secrets.
 *
 * - Each person has one identity key pair (ECDH P-256). The private key is locked with a passcode the person chooses
 *   (PBKDF2-SHA256, 600,000 rounds, AES-256-GCM) and only the locked copy is stored by EDUCOM.
 * - Each conversation has a random AES-256-GCM key per version. That key is wrapped to every member's public key and to
 *   the school's safeguarding public key (ephemeral ECDH + HKDF-SHA256 + AES-GCM).
 * - Messages are AES-GCM under the conversation key, with the conversation id and key version bound in as extra data.
 * EDUCOM's servers store only public keys, locked private keys, wrapped keys and ciphertext.
 */

export type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const PBKDF2_ROUNDS = 600_000;
export const MIN_PASSCODE = 10;

export type Locked = { v: 1; salt: string; iv: string; ct: string };
export type Wrapped = { v: 1; epk: string; iv: string; ct: string };
export type Sealed = { v: 1; iv: string; ct: string };

const b64 = (b: ArrayBuffer | Uint8Array) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s);
};
const unb64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n: number): Bytes => globalThis.crypto.getRandomValues(new Uint8Array(n));

const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;

/** A new identity (or safeguarding/platform) key pair. The private key is extractable only so it can be locked. */
export async function newKeyPair() {
  const kp = await subtle().generateKey(ECDH, true, ["deriveBits"]);
  return { publicKey: b64(await subtle().exportKey("spki", kp.publicKey)), privateKey: kp.privateKey };
}

export async function importPublic(spki: string) {
  return subtle().importKey("spki", unb64(spki), ECDH, true, []);
}

/** Short fingerprint of a public key, to notice when someone has reset their key. */
export async function fingerprint(spki: string) {
  return b64(await subtle().digest("SHA-256", unb64(spki))).slice(0, 16);
}

async function passKey(passcode: string, salt: Bytes) {
  const base = await subtle().importKey("raw", enc.encode(passcode.normalize("NFKC")) as Bytes, "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ROUNDS }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function lockPrivate(privateKey: CryptoKey, passcode: string): Promise<Locked> {
  if (passcode.length < MIN_PASSCODE) throw new Error(`Use at least ${MIN_PASSCODE} characters.`);
  const salt = rand(16), iv = rand(12);
  const raw = await subtle().exportKey("pkcs8", privateKey);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv }, await passKey(passcode, salt), raw);
  return { v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

/** Opens a locked private key. Throws "wrong passcode" on a bad passcode. The result can't be exported again. */
export async function unlockPrivate(locked: Locked, passcode: string, extractable = false) {
  let raw: ArrayBuffer;
  try {
    raw = await subtle().decrypt({ name: "AES-GCM", iv: unb64(locked.iv) }, await passKey(passcode, unb64(locked.salt)), unb64(locked.ct));
  } catch { throw new Error("wrong passcode"); }
  return subtle().importKey("pkcs8", raw, ECDH, extractable, ["deriveBits"]);
}

async function wrapKeyFor(privateKey: CryptoKey, publicKey: CryptoKey, salt: Bytes) {
  const bits = await subtle().deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
  const hk = await subtle().importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: enc.encode("educom-chat-wrap-v1") as Bytes }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Wraps raw key bytes (a conversation key, or a safeguarding private key) to a recipient's public key. */
export async function wrapTo(raw: Bytes, recipientSpki: string): Promise<Wrapped> {
  const eph = await subtle().generateKey(ECDH, true, ["deriveBits"]);
  const epk: Bytes = new Uint8Array(await subtle().exportKey("spki", eph.publicKey));
  const iv = rand(12);
  const k = await wrapKeyFor(eph.privateKey, await importPublic(recipientSpki), epk);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv }, k, raw);
  return { v: 1, epk: b64(epk), iv: b64(iv), ct: b64(ct) };
}

export async function unwrapWith(w: Wrapped, privateKey: CryptoKey): Promise<Bytes> {
  const epk = unb64(w.epk);
  const k = await wrapKeyFor(privateKey, await importPublic(w.epk), epk);
  return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: unb64(w.iv) }, k, unb64(w.ct)));
}

/** Private key bytes, for wrapping a safeguarding or platform key to a holder. */
export async function privateBytes(privateKey: CryptoKey) {
  return new Uint8Array(await subtle().exportKey("pkcs8", privateKey));
}
export async function privateFromBytes(raw: Bytes) {
  return subtle().importKey("pkcs8", raw, ECDH, true, ["deriveBits"]);
}

export const newConversationKey = () => rand(32);

const aad = (conversationId: string, version: number) => <Bytes>enc.encode(`educom-chat:${conversationId}:${version}`);

export async function sealText(key: Bytes, conversationId: string, version: number, text: string): Promise<Sealed> {
  const k = await subtle().importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const iv = rand(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aad(conversationId, version) }, k, enc.encode(text) as Bytes);
  return { v: 1, iv: b64(iv), ct: b64(ct) };
}

export async function openText(key: Bytes, conversationId: string, version: number, s: Sealed): Promise<string> {
  const k = await subtle().importKey("raw", key, "AES-GCM", false, ["decrypt"]);
  return dec.decode(await subtle().decrypt({ name: "AES-GCM", iv: unb64(s.iv), additionalData: aad(conversationId, version) }, k, unb64(s.ct)));
}

/** Shape checks for what the server stores, so a malformed upload is refused before it lands. */
const isB64 = (x: unknown, max: number) => typeof x === "string" && x.length > 0 && x.length <= max && /^[A-Za-z0-9+/]+=*$/.test(x);
export const isLocked = (x: unknown): x is Locked => !!x && typeof x === "object" && (x as Locked).v === 1 && isB64((x as Locked).salt, 64) && isB64((x as Locked).iv, 32) && isB64((x as Locked).ct, 1024);
export const isWrapped = (x: unknown): x is Wrapped => !!x && typeof x === "object" && (x as Wrapped).v === 1 && isB64((x as Wrapped).epk, 256) && isB64((x as Wrapped).iv, 32) && isB64((x as Wrapped).ct, 1024);
export const isSealed = (x: unknown, maxChars = 12_000): x is Sealed => !!x && typeof x === "object" && (x as Sealed).v === 1 && isB64((x as Sealed).iv, 32) && isB64((x as Sealed).ct, maxChars);
export const isSpki = (x: unknown) => isB64(x, 256);
