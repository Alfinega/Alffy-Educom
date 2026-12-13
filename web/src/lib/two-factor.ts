import "server-only";
import { randomUUID } from "node:crypto";
import { generateRandomString, symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import { eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { auth } from "./better-auth";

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
