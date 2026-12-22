import "server-only";
import { and, count, eq, gt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { loginBlock } from "./safety";

/* Passkeys (C-EDU-051): sign in with the phone's or computer's own lock (fingerprint, face or PIN) instead of a password.
   A passkey needs the device's lock every time (user verification required), so it counts as two-step sign-in on its own.
   Adding one needs the account password first; anyone who needs two-step sign-in still sets up the authenticator app,
   so password sign-in always has its second step too. */

export const MAX_PASSKEYS = 10;
export const PASSKEY_INTENT_MINUTES = 5;

/** The site passkeys are tied to: the host of BETTER_AUTH_URL (educom.alfinega.com in production, localhost locally). */
export function passkeyRpId() {
  try {
    return new URL(process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").hostname;
  } catch {
    return "educom.alfinega.com";
  }
}

/** Why this person can't sign in with a passkey right now, or null. Same rules as password sign-in, minus the password. */
export async function passkeyBlock(userId: string): Promise<string | null> {
  const u = await db.query.users.findFirst({ where: eq(s.users.id, userId) });
  if (!u || u.deletedAt) return "This passkey's account no longer exists.";
  if (u.lockedUntil && u.lockedUntil > new Date()) return "Too many failed attempts. Try again in a few minutes.";
  return loginBlock(u.id, u.systemRole);
}

export const passkeyCount = async (userId: string) =>
  (await db.select({ n: count() }).from(s.passkeys).where(eq(s.passkeys.userId, userId)))[0]?.n ?? 0;

const intentId = (userId: string) => `educom:passkey-intent:${userId}`;

/** Marks that this person just confirmed their password to add a passkey (valid for 5 minutes, used once). */
export async function allowPasskeyRegistration(userId: string) {
  await db.delete(s.verifications).where(eq(s.verifications.identifier, intentId(userId)));
  await db.insert(s.verifications).values({ id: crypto.randomUUID(), identifier: intentId(userId), value: "1", expiresAt: new Date(Date.now() + PASSKEY_INTENT_MINUTES * 60_000) });
}

/** Uses up the mark. False when the password wasn't confirmed in the last 5 minutes. */
export async function takePasskeyIntent(userId: string) {
  const gone = await db.delete(s.verifications).where(and(eq(s.verifications.identifier, intentId(userId)), gt(s.verifications.expiresAt, new Date()))).returning({ id: s.verifications.id });
  return gone.length > 0;
}

export const listPasskeys = (userId: string) =>
  db.select({ id: s.passkeys.id, name: s.passkeys.name, deviceType: s.passkeys.deviceType, backedUp: s.passkeys.backedUp, createdAt: s.passkeys.createdAt, lastUsedAt: s.passkeys.lastUsedAt })
    .from(s.passkeys).where(eq(s.passkeys.userId, userId)).orderBy(s.passkeys.createdAt);
