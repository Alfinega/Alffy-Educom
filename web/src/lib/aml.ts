import "server-only";
import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { UserError } from "./errors";
import { allAlerts, amlSettings, type AmlSettings, type MoneyIn, type Overpaid } from "./aml-rules";

type Actor = { user: { id: string }; school: { id: string } | null; impersonation?: { id: string; by: { id: string } } | null };

export async function amlSettingsOf(): Promise<AmlSettings> {
  const [row] = await db.select({ value: s.platformSettings.value }).from(s.platformSettings).where(eq(s.platformSettings.key, "aml"));
  return amlSettings(row?.value as Partial<AmlSettings> | undefined);
}

/** Runs the rules over the last 35 days of cleared money and stores new alerts. Safe to run again: known alerts are skipped. */
export async function runAmlChecks(now = new Date()) {
  const st = await amlSettingsOf();
  const since = new Date(now.getTime() - 35 * 86_400_000);
  const fees = await db.select({ id: s.payments.id, schoolId: s.payments.schoolId, studentId: s.invoices.studentId, amount: s.payments.amount, method: s.payments.method, phone: s.payments.payerPhone, at: s.payments.clearedAt })
    .from(s.payments).innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
    .where(and(inArray(s.payments.status, ["cleared", "refunded"]), gte(s.payments.clearedAt, since)));
  const tops = await db.select({ id: s.walletTopups.id, schoolId: s.walletTopups.schoolId, amount: s.walletTopups.amount, method: s.walletTopups.method, phone: s.walletTopups.phone, at: s.walletTopups.clearedAt })
    .from(s.walletTopups).where(and(eq(s.walletTopups.status, "cleared"), gte(s.walletTopups.clearedAt, since)));
  const rows: MoneyIn[] = [
    ...fees.map((f) => ({ ...f, kind: "fee" as const, at: f.at! })),
    ...tops.map((t) => ({ ...t, kind: "wallet" as const, studentId: null, at: t.at! })),
  ];
  const overpaid: Overpaid[] = (await db.execute(sql`
    select r.id as "refundId", r.school_id as "schoolId", r.payment_id as "paymentId", r.amount as "refundAmount",
      (i.amount - i.discount) as "invoiceDue",
      (select coalesce(sum(p2.amount), 0) from payments p2 where p2.invoice_id = i.id and p2.status in ('cleared','refunded')) as "paidTotal"
    from refunds r join payments p on p.id = r.payment_id join invoices i on i.id = p.invoice_id
    where r.status <> 'rejected' and r.created_at >= ${since}`)).rows.map((r) => ({ ...(r as Overpaid), invoiceDue: Number((r as Overpaid).invoiceDue), paidTotal: Number((r as Overpaid).paidTotal), refundAmount: Number((r as Overpaid).refundAmount) }));
  const alerts = allAlerts(rows, overpaid, st, now);
  let added = 0;
  for (const a of alerts) {
    const [row] = await db.insert(s.amlAlerts).values(a).onConflictDoNothing({ target: s.amlAlerts.key }).returning({ id: s.amlAlerts.id });
    if (row) added++;
  }
  return { checked: rows.length, alerts: alerts.length, added };
}

export async function amlAlertsList(status: "open" | "closed") {
  return db.select({ a: s.amlAlerts, school: s.schools.name }).from(s.amlAlerts).leftJoin(s.schools, eq(s.schools.id, s.amlAlerts.schoolId))
    .where(status === "open" ? eq(s.amlAlerts.status, "open") : ne(s.amlAlerts.status, "open")).orderBy(desc(s.amlAlerts.createdAt)).limit(100);
}

/** EDUCOM staff close an alert: cleared (with why) or reported to the Financial Intelligence Authority (with the report's reference). */
export async function decideAmlAlert(ctx: Actor, v: { id: string; outcome: "cleared" | "reported"; note: string }) {
  if (v.note.trim().length < 5) throw new UserError(v.outcome === "reported" ? "Give the report's reference and date." : "Say why it isn't suspicious.");
  const [a] = await db.update(s.amlAlerts).set({ status: v.outcome, decidedBy: ctx.user.id, decidedAt: new Date(), note: v.note.trim() })
    .where(and(eq(s.amlAlerts.id, v.id), eq(s.amlAlerts.status, "open"))).returning();
  if (!a) throw new UserError("That alert was already closed.");
  await audit({ ...ctx, school: a.schoolId ? { id: a.schoolId } : null }, `aml.alert.${v.outcome}`, "aml_alert", a.id, { rule: a.rule, note: v.note.trim() });
  return a;
}

export async function saveAmlSettings(ctx: Actor, v: AmlSettings) {
  const before = await amlSettingsOf();
  const value = amlSettings(v);
  await db.insert(s.platformSettings).values({ key: "aml", value, updatedBy: ctx.user.id })
    .onConflictDoUpdate({ target: s.platformSettings.key, set: { value, updatedBy: ctx.user.id, updatedAt: new Date() } });
  await audit({ ...ctx, school: null }, "aml.settings.update", "platform_settings", "aml", { before, after: value });
  return value;
}
