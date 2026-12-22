"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { refuseInSupportSession, requireCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { deviceName } from "@/lib/notifications";
import { setPresencePrefs } from "@/lib/presence";
import { pushEndpointOk } from "@/lib/presence-rules";
import { pushReady, sendPush } from "@/lib/push";
import type { FormState } from "@/components/action-form";
import { flag, readField } from "@/lib/form";

/** Whether others see when you're online and when you've read their messages (C-EDU-058). */
export async function saveChatPrivacy(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const v = { showOnline: readField(fd, "showOnline", flag), readReceipts: readField(fd, "readReceipts", flag) };
    await setPresencePrefs(ctx.user.id, v);
    await audit(ctx, "account.chat_privacy", "user", ctx.user.id, v);
    revalidatePath("/account");
    return "Saved. While one of these is off, you won't see it for others either.";
  });
}

const subZ = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }) });

/** Saves this browser's push subscription, so notices reach it when EDUCOM isn't open. */
export async function savePushSubscription(input: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!pushReady()) throw new UserError("Push notifications aren't switched on for EDUCOM yet.");
    const v = subZ.parse(input);
    if (!pushEndpointOk(v.endpoint)) throw new UserError("This browser's push service isn't supported.");
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.pushSubscriptions).where(eq(s.pushSubscriptions.userId, ctx.user.id));
    if (n >= 10) throw new UserError("You have push turned on on 10 devices. Turn it off on one first.");
    const device = deviceName((await headers()).get("user-agent"));
    // An endpoint belongs to one browser; if it moved to another account on a shared device, it now follows the new one.
    await db.insert(s.pushSubscriptions).values({ userId: ctx.user.id, endpoint: v.endpoint, p256dh: v.keys.p256dh, auth: v.keys.auth, device })
      .onConflictDoUpdate({ target: s.pushSubscriptions.endpoint, set: { userId: ctx.user.id, p256dh: v.keys.p256dh, auth: v.keys.auth, device } });
    await audit(ctx, "account.push_on", "user", ctx.user.id, { device });
    revalidatePath("/account");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof UserError ? e.message : "Couldn't turn on push notifications." };
  }
}

export async function removePushSubscription(endpoint: string): Promise<{ ok: boolean }> {
  const ctx = await requireCtx();
  const r = await db.delete(s.pushSubscriptions).where(and(eq(s.pushSubscriptions.userId, ctx.user.id), eq(s.pushSubscriptions.endpoint, z.string().max(1000).parse(endpoint)))).returning({ id: s.pushSubscriptions.id });
  if (r.length) await audit(ctx, "account.push_off", "user", ctx.user.id, {});
  revalidatePath("/account");
  return { ok: true };
}

export async function testPush(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const r = await sendPush([ctx.user.id], { title: "EDUCOM test notification", body: "Push notifications work on this device.", href: "/account" });
    return r.sent ? `Sent to ${r.sent} device${r.sent === 1 ? "" : "s"}.` : "No device took it. Turn push on in this browser first.";
  });
}
