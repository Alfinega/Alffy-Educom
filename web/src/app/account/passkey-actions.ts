"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { auth } from "@/lib/better-auth";
import { refuseInSupportSession, requireCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { allowPasskeyRegistration, MAX_PASSKEYS, passkeyCount } from "@/lib/passkeys";
import { readField } from "@/lib/form";
import type { FormState } from "@/components/action-form";

/* Adding and removing passkeys (C-EDU-051). Better Auth checks the device's answer; EDUCOM adds the password check,
   the limit of 10, the audit log and the notice (those last two run in better-auth.ts so every route gets them). */

type Step = { ok: true; options?: unknown; message?: string } | { ok: false; error: string };

function why(e: unknown, fallback: string) {
  if (e instanceof UserError) return e.message;
  if (e instanceof APIError) {
    if (/password/i.test(e.message)) return "Your password isn't right.";
    if (/challenge/i.test(e.message)) return "That took too long. Start again.";
    if (e.status === "FORBIDDEN" && e.message) return e.message;
    return fallback;
  }
  console.error(e);
  return fallback;
}

/** Step 1: the password, then the options the browser hands to the device. */
export async function passkeyAddOptions(password: string): Promise<Step> {
  try {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!password) throw new UserError("Enter your password.");
    if (await passkeyCount(ctx.user.id) >= MAX_PASSKEYS) throw new UserError(`You already have ${MAX_PASSKEYS} passkeys. Remove one first.`);
    await auth.api.verifyPassword({ body: { password }, headers: await headers() });
    await allowPasskeyRegistration(ctx.user.id);
    // The name the device shows in its list of passkeys: the person's email.
    const options = await auth.api.generatePasskeyRegistrationOptions({ query: { name: ctx.user.email }, headers: await headers() });
    return { ok: true, options };
  } catch (e) {
    return { ok: false, error: why(e, "We couldn't start adding a passkey. Try again.") };
  }
}

/** Step 2: the device's answer, saved under a name the person chose. */
export async function passkeyAddFinish(response: unknown, name: string): Promise<Step> {
  try {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!response || typeof response !== "object") throw new UserError("That didn't work. Start again.");
    const label = name.trim().slice(0, 60) || "Passkey";
    await auth.api.verifyPasskeyRegistration({ body: { response: response as never, name: label }, headers: await headers() });
    revalidatePath("/account");
    return { ok: true, message: `Passkey "${label}" added. You can now sign in with it from the sign-in page.` };
  } catch (e) {
    return { ok: false, error: why(e, "That passkey couldn't be added. Try again.") };
  }
}

export async function removePasskey(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const id = readField(fd, "id", z.string().trim().min(1).max(200));
    const mine = await db.query.passkeys.findFirst({ where: and(eq(s.passkeys.id, id), eq(s.passkeys.userId, ctx.user.id)) });
    if (!mine) throw new UserError("That passkey isn't on your account.");
    await auth.api.deletePasskey({ body: { id }, headers: await headers() });
    revalidatePath("/account");
    return "Passkey removed. That device can't sign in with it any more.";
  });
}
