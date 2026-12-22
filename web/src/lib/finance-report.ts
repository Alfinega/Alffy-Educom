import "server-only";
import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { collectionRate, groupTotals, lastMonths } from "./finance-rules";
import { streamLabel, streamsOf, todayUG } from "./queries";

type Term = { id: string; yearId: string; startsOn: string; endsOn: string };
const METHOD: Record<string, string> = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", card: "Card", bank: "Bank", cash: "Cash" };
const kampala = (day: string, end = false) => new Date(`${day}T${end ? "23:59:59.999" : "00:00:00"}+03:00`);

/** Finance figures for one term: what was billed and collected against it, and money in and out during its dates (C-EDU-041). */
export async function financeReport(schoolId: string, term: Term) {
  const [invoices, streams] = await Promise.all([
    db.select({ i: s.invoices, streamId: s.enrolments.streamId }).from(s.invoices)
      .leftJoin(s.enrolments, and(eq(s.enrolments.studentId, s.invoices.studentId), eq(s.enrolments.yearId, term.yearId)))
      .where(and(eq(s.invoices.schoolId, schoolId), eq(s.invoices.termId, term.id))),
    streamsOf(schoolId),
  ]);
  const live = invoices.filter((r) => r.i.status !== "void");
  const ids = live.map((r) => r.i.id);
  const paid = ids.length ? await db.select({ invoiceId: s.payments.invoiceId, amount: sql<number>`(${s.payments.amount} - ${s.payments.refunded})::bigint`.mapWith(Number) }).from(s.payments)
    .where(and(inArray(s.payments.invoiceId, ids), eq(s.payments.status, "cleared"))) : [];
  const paidBy = new Map<string, number>();
  for (const p of paid) paidBy.set(p.invoiceId, (paidBy.get(p.invoiceId) ?? 0) + p.amount);
  const billed = live.reduce((a, r) => a + r.i.amount, 0);
  const discounts = live.reduce((a, r) => a + r.i.discount, 0);
  const due = billed - discounts;
  const collected = live.reduce((a, r) => a + Math.min(paidBy.get(r.i.id) ?? 0, r.i.amount - r.i.discount), 0);
  const label = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const byClass = [...groupTotals(live, (r) => (r.streamId && label.get(r.streamId)) || "No class", (r) => r.i.amount - r.i.discount)].map((g) => {
    const rows = live.filter((r) => ((r.streamId && label.get(r.streamId)) || "No class") === g.name);
    const got = rows.reduce((a, r) => a + Math.min(paidBy.get(r.i.id) ?? 0, r.i.amount - r.i.discount), 0);
    return { name: g.name, due: g.total, collected: got, outstanding: g.total - got, rate: collectionRate(got, g.total), invoices: rows.length };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const from = kampala(term.startsOn), to = kampala(term.endsOn, true);
  const [inPeriod, spent] = await Promise.all([
    db.select({ amount: s.payments.amount, method: s.payments.method }).from(s.payments)
      .where(and(eq(s.payments.schoolId, schoolId), eq(s.payments.status, "cleared"), gte(s.payments.clearedAt, from), lte(s.payments.clearedAt, to))),
    db.select().from(s.expenses).where(and(eq(s.expenses.schoolId, schoolId), isNull(s.expenses.voidedAt), gte(s.expenses.spentOn, term.startsOn), lte(s.expenses.spentOn, term.endsOn))),
  ]);
  const moneyIn = inPeriod.reduce((a, p) => a + p.amount, 0);
  const moneyOut = spent.reduce((a, e) => a + e.amount, 0);
  return {
    billed, discounts, due, collected, outstanding: due - collected, rate: collectionRate(collected, due), invoices: live.length, voided: invoices.length - live.length,
    byClass,
    moneyIn, moneyOut, net: moneyIn - moneyOut,
    byMethod: groupTotals(inPeriod, (p) => METHOD[p.method] ?? p.method, (p) => p.amount),
    byCategory: groupTotals(spent, (e) => e.category, (e) => e.amount),
  };
}

/** Money in (cleared fees) and out (expenses) per month for the last 12 months. */
export async function monthlyTrend(schoolId: string) {
  const months = lastMonths(todayUG());
  const start = kampala(`${months[0]}-01`);
  const [pin, pout] = await Promise.all([
    db.select({ m: sql<string>`to_char(${s.payments.clearedAt} at time zone 'Africa/Kampala', 'YYYY-MM')`, total: sql<string>`sum(${s.payments.amount})` }).from(s.payments)
      .where(and(eq(s.payments.schoolId, schoolId), eq(s.payments.status, "cleared"), gte(s.payments.clearedAt, start))).groupBy(sql`1`),
    db.select({ m: sql<string>`to_char(${s.expenses.spentOn}, 'YYYY-MM')`, total: sql<string>`sum(${s.expenses.amount})` }).from(s.expenses)
      .where(and(eq(s.expenses.schoolId, schoolId), isNull(s.expenses.voidedAt), gte(s.expenses.spentOn, `${months[0]}-01`))).groupBy(sql`1`),
  ]);
  const get = (rows: { m: string; total: string }[], k: string) => Number(rows.find((r) => r.m === k)?.total ?? 0);
  return months.map((k) => ({ month: k, moneyIn: get(pin, k), moneyOut: get(pout, k) }));
}

