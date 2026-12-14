import "server-only";
import { randomUUID } from "node:crypto";
import { generateRandomString, symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import { eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import QRCode from "qrcode";
import { auth } from "./better-auth";
import { UserError } from "./errors";

/** Reads a user's Better Auth two-factor row, decrypted, for the account screen (QR during setup, backup codes left). */
export async function twoFactorState(userId: string, email = "") {
  const row = await db.query.twoFactors.findFirst({ where: eq(s.twoFactors.userId, userId) });
  if (!row) return null;
  const { secretConfig } = await auth.$context;
  const secret = await symmetricDecrypt({ key: secretConfig, data: row.secret });
  const codes = JSON.parse(await symmetricDecrypt({ key: secretConfig, data: row.backupCodes })) as string[];
  // Same URI Better Auth builds, so the app and the server agree on the secret's encoding.
  const uri = createOTP(secret, { digits: 6, period: 30 }).url("EDUCOM", email);
  const key = new URL(uri).searchParams.get("secret") ?? "";
  return { uri, key, codes, verified: row.verified !== false };
}

/**
 * Starts two-step setup for a signed-in user who hasn't got it yet, so the account page can show the QR code
 * and the key straight away (no extra button or password step before the secret appears). Writes the same
 * row Better Auth's /two-factor/enable writes: encrypted secret, 10 encrypted backup codes, verified = false.
 * Two-step only turns on when the user types a correct code from their app (Better Auth verifyTOTP).
 */
export async function ensurePendingTwoFactor(userId: string) {
  const { secretConfig } = await auth.$context;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
    const row = await tx.query.twoFactors.findFirst({ where: eq(s.twoFactors.userId, userId) });
    if (row) return;
    const codes = Array.from({ length: 10 }, () => generateRandomString(10, "a-z", "0-9", "A-Z")).map((c) => `${c.slice(0, 5)}-${c.slice(5)}`);
    await tx.insert(s.twoFactors).values({
      id: randomUUID(),
      userId,
      secret: await symmetricEncrypt({ key: secretConfig, data: generateRandomString(32) }),
      backupCodes: await symmetricEncrypt({ key: secretConfig, data: JSON.stringify(codes) }),
      verified: false,
    });
  });
}

/* ---------- First-time setup, shared by the website and the apps ---------- */

const PERIOD = 30;
/** Setup accepts codes up to a minute either side, so a phone clock a little off still works. */
const SETUP_WINDOW = 2;
/** How far either side we look to tell someone their phone's clock is wrong (never accepted, only explained). */
const DRIFT_STEPS = 40; // 20 minutes

export type TwoStepSetup = {
  /** otpauth:// link that opens the authenticator app on the same phone. */
  uri: string;
  /** The setup key (Base32), for typing into the app by hand. */
  key: string;
  account: string;
  issuer: string;
  /** The QR code as rows of "1" (dark) and "0" (light), so an app can draw it with no QR library. */
  qr: string[];
};

function qrRows(text: string) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const rows: string[] = [];
  for (let y = 0; y < modules.size; y++) {
    let r = "";
    for (let x = 0; x < modules.size; x++) r += modules.get(y, x) ? "1" : "0";
    rows.push(r);
  }
  return rows;
}

async function pendingRow(userId: string) {
  const row = await db.query.twoFactors.findFirst({ where: eq(s.twoFactors.userId, userId) });
  return row && row.verified === false ? row : null;
}

/** Starts (or continues) setup and returns what the person needs to add EDUCOM to their authenticator app. */
export async function setupDetails(userId: string, email: string): Promise<TwoStepSetup> {
  await ensurePendingTwoFactor(userId);
  const tf = await twoFactorState(userId, email);
  if (!tf || tf.verified) throw new UserError("Two-step sign-in is already on.");
  return { uri: tf.uri, key: tf.key, account: email, issuer: "EDUCOM", qr: qrRows(tf.uri) };
}

/** Throws away an unfinished setup and makes a new key (for "the code never matches" or a lost phone mid-setup). */
export async function restartSetup(userId: string, email: string): Promise<TwoStepSetup> {
  const u = await db.query.users.findFirst({ where: eq(s.users.id, userId) });
  if (u?.twoFactorEnabled) throw new UserError("Two-step sign-in is already on.");
  await db.delete(s.twoFactors).where(eq(s.twoFactors.userId, userId));
  return setupDetails(userId, email);
}

/** How many 30-second steps the code is away from now, within ±20 minutes, or null if the code isn't from this key at all. */
async function codeOffset(secret: string, code: string, now = Date.now()) {
  const otp = createOTP(secret, { digits: 6, period: PERIOD });
  const step = Math.floor(now / 1000 / PERIOD);
  for (let d = 0; d <= DRIFT_STEPS; d++) {
    for (const off of d === 0 ? [0] : [d, -d]) {
      if ((await otp.hotp(step + off)) === code) return off;
    }
  }
  return null;
}

/** A plain explanation of why a code didn't work, for the setup screen and the sign-in code step. */
async function explain(secret: string, code: string) {
  const off = await codeOffset(secret, code);
  if (off === null || Math.abs(off) <= 1) return null;
  const mins = Math.max(1, Math.round((Math.abs(off) * PERIOD) / 60));
  return `That code is from about ${mins} minute${mins === 1 ? "" : "s"} ${off > 0 ? "ahead" : "behind"}: your phone's clock is ${off > 0 ? "fast" : "slow"}. Turn on "Set time automatically" (Settings > Date & time), then try the newest code.`;
}

const notFromThisKey =
  "That code isn't from the key shown here. If EDUCOM is in your authenticator app more than once (from an earlier try), delete the old entries, add this key again, and type the newest code. Or tap \"Get a new key\".";

/**
 * Finishes setup: checks the code against the pending key and turns two-step sign-in on.
 * Done here rather than through Better Auth's verify-totp so that (1) a clock up to a minute off still works and a
 * wrong clock is explained, and (2) the person's current session is kept, so the app isn't signed out by it.
 * Writes exactly what Better Auth writes on success: two_factors.verified = true and users.two_factor_enabled = true.
 */
export async function confirmSetup(userId: string, rawCode: string): Promise<string[]> {
  const code = rawCode.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) throw new UserError("Type the 6-digit code your authenticator app shows for EDUCOM.");
  const row = await pendingRow(userId);
  if (!row) throw new UserError("Setup has expired. Start again to get a key.");
  const { secretConfig } = await auth.$context;
  const secret = await symmetricDecrypt({ key: secretConfig, data: row.secret });
  const off = await codeOffset(secret, code);
  if (off === null) throw new UserError(notFromThisKey);
  if (Math.abs(off) > SETUP_WINDOW) throw new UserError((await explain(secret, code))!);
  await db.transaction(async (tx) => {
    await tx.update(s.twoFactors).set({ verified: true, failedVerificationCount: 0, lockedUntil: null }).where(eq(s.twoFactors.id, row.id));
    await tx.update(s.users).set({ twoFactorEnabled: true, updatedAt: new Date() }).where(eq(s.users.id, userId));
  });
  return JSON.parse(await symmetricDecrypt({ key: secretConfig, data: row.backupCodes })) as string[];
}

/**
 * After a failed sign-in code: if the code would have matched with a wrong phone clock, say so.
 * Reads the user from the two-step sign-in cookie Better Auth set after the password. Best effort: null when unsure.
 */
export async function explainSignInCode(cookieHeader: string, rawCode: string): Promise<string | null> {
  try {
    const code = rawCode.replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return null;
    const m = /(?:^|;\s*)(?:__Secure-)?educom\.two_factor=([^;]+)/.exec(cookieHeader);
    if (!m) return null;
    const value = decodeURIComponent(m[1]);
    const identifier = value.slice(0, value.lastIndexOf("."));
    if (!identifier) return null;
    const v = await db.query.verifications.findFirst({ where: eq(s.verifications.identifier, identifier) });
    if (!v || v.expiresAt < new Date()) return null;
    const row = await db.query.twoFactors.findFirst({ where: eq(s.twoFactors.userId, v.value) });
    if (!row || row.verified === false) return null;
    const { secretConfig } = await auth.$context;
    return explain(await symmetricDecrypt({ key: secretConfig, data: row.secret }), code);
  } catch {
    return null;
  }
}
