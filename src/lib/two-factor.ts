import "server-only";
import { symmetricDecrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import { eq } from "drizzle-orm";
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
