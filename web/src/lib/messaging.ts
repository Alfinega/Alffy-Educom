import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { UserError } from "./errors";
import { assertFeature } from "./safety";
import { emailLayout, mailConfigured, sendMail } from "./mail";
import { brandColour, emailPrefs } from "./school-prefs";
import type { SchoolSettings } from "@/db/schema";

/**
 * SMS goes through Africa's Talking when AT_USERNAME and AT_API_KEY are set (AT_SENDER_ID optional, AT_BASE_URL defaults
 * to the live API; use https://api.sandbox.africastalking.com with username "sandbox" to test). Email goes through the
 * SMTP settings in mail.ts. Without them, messages are recorded with a sandbox reference so credits and history still work.
 */
const env = (k: string) => process.env[k]?.trim() || "";
export const smsConfigured = () => !!(env("AT_USERNAME") && env("AT_API_KEY"));

async function sendSms(to: string, body: string): Promise<{ ok: true; ref: string } | { ok: false; error: string }> {
  if (!smsConfigured()) return { ok: true, ref: `sandbox-${crypto.randomUUID().slice(0, 8)}` };
  const form = new URLSearchParams({ username: env("AT_USERNAME"), to, message: body });
  if (env("AT_SENDER_ID")) form.set("from", env("AT_SENDER_ID"));
  try {
    const res = await fetch(`${env("AT_BASE_URL") || "https://api.africastalking.com"}/version1/messaging`, {
      method: "POST", headers: { apiKey: env("AT_API_KEY"), accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, body: form,
    });
    if (!res.ok) return { ok: false, error: `SMS provider error (HTTP ${res.status})` };
    const r = await res.json() as { SMSMessageData?: { Recipients?: { status?: string; messageId?: string }[] } };
    const rec = r.SMSMessageData?.Recipients?.[0];
    return rec?.status === "Success" && rec.messageId ? { ok: true, ref: rec.messageId } : { ok: false, error: rec?.status ?? "SMS not accepted" };
  } catch {
    return { ok: false, error: "SMS provider unreachable" };
  }
}

async function deliver(msg: { channel: string; to: string; subject?: string; body?: string }, school?: { name: string; email: string | null; settings: SchoolSettings }): Promise<{ ok: true; ref: string } | { ok: false; error: string }> {
  if (msg.channel === "sms" && !/^\+2567\d{8}$/.test(msg.to)) return { ok: false, error: "Not a Ugandan mobile number" };
  if (msg.channel === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(msg.to)) return { ok: false, error: "Not an email address" };
  if (msg.channel === "sms") return sendSms(msg.to, msg.body ?? "");
  if (mailConfigured()) {
    const prefs = school ? emailPrefs(school) : { fromName: undefined, replyTo: undefined };
    const html = school ? emailLayout(escapeHtml(msg.subject ?? `Message from ${school.name}`), [escapeHtml(msg.body ?? "").replace(/\n/g, "<br>")], `${escapeHtml(school.name)} · sent with EDUCOM`, { colour: brandColour(school.settings), name: school.name })
      : escapeHtml(msg.body ?? "").replace(/\n/g, "<br>");
    const r = await sendMail({ to: msg.to, subject: msg.subject ?? (school ? `Message from ${school.name}` : "Message from your school"), text: msg.body ?? "", html, fromName: prefs.fromName, replyTo: prefs.replyTo });
    return r.ok ? { ok: true, ref: `smtp-${crypto.randomUUID().slice(0, 8)}` } : { ok: false, error: r.error ?? "Email not sent" };
  }
  return { ok: true, ref: `sandbox-${crypto.randomUUID().slice(0, 8)}` };
}

const escapeHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export { smsCredits } from "./messaging-credits";
import { smsCredits } from "./messaging-credits";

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
  const sender = msgs.some((m) => m.channel === "email") ? await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId) }) : undefined;
  for (const m of msgs) {
    const r = await deliver(m, sender ?? undefined);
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
