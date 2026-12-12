import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { UserError } from "./errors";
import { assertFeature } from "./safety";

/**
 * ASSUMPTION: no SMS or email provider is chosen yet (Africa's Talking is the likely SMS choice for Uganda).
 * This sandbox adapter records every message in the outbox and marks it sent with a sandbox reference,
 * so credits, delivery reports and history all work. Swapping in a real provider only changes `deliver`.
 */
async function deliver(msg: { channel: string; to: string }): Promise<{ ok: true; ref: string } | { ok: false; error: string }> {
  if (msg.channel === "sms" && !/^\+2567\d{8}$/.test(msg.to)) return { ok: false, error: "Not a Ugandan mobile number" };
  if (msg.channel === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(msg.to)) return { ok: false, error: "Not an email address" };
  return { ok: true, ref: `sandbox-${crypto.randomUUID().slice(0, 8)}` };
}

export const smsCredits = (body: string) => Math.max(1, Math.ceil(body.length / 160));

export type OutMsg = { channel: "sms" | "email"; to: string; subject?: string; body: string; kind?: string; announcementId?: string };

/** Sends a batch. SMS needs enough prepaid credits for the whole batch, or nothing is sent. */
export async function send(schoolId: string, msgs: OutMsg[]) {
  if (!msgs.length) return { sent: 0, failed: 0, credits: 0 };
  for (const ch of new Set(msgs.map((m) => m.channel))) await assertFeature(schoolId, ch); // kill switch
  const need = msgs.filter((m) => m.channel === "sms").reduce((a, m) => a + smsCredits(m.body), 0);
  if (need) {
    const school = await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId) });
    const have = school?.settings.smsCredits ?? 0;
    if (have < need) throw new UserError(`Not enough SMS credits: this needs ${need}, the school has ${have}. Top up in Settings.`);
    await db.update(s.schools).set({ settings: sql`jsonb_set(${s.schools.settings}, '{smsCredits}', to_jsonb(coalesce((${s.schools.settings}->>'smsCredits')::int, 0) - ${need}))` }).where(eq(s.schools.id, schoolId));
  }
  let sent = 0, failed = 0, refund = 0;
  for (const m of msgs) {
    const r = await deliver(m);
    const credits = m.channel === "sms" ? smsCredits(m.body) : 0;
    if (r.ok) sent++; else { failed++; refund += credits; }
    await db.insert(s.outbox).values({
      schoolId, announcementId: m.announcementId, channel: m.channel, to: m.to, subject: m.subject, body: m.body, kind: m.kind ?? "broadcast",
      status: r.ok ? "sent" : "failed", providerRef: r.ok ? r.ref : null, error: r.ok ? null : r.error, credits: r.ok ? credits : 0,
    });
  }
  if (refund) await db.update(s.schools).set({ settings: sql`jsonb_set(${s.schools.settings}, '{smsCredits}', to_jsonb(coalesce((${s.schools.settings}->>'smsCredits')::int, 0) + ${refund}))` }).where(eq(s.schools.id, schoolId));
  return { sent, failed, credits: need - refund };
}
