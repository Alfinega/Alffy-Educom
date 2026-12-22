import "server-only";
import { and, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { groupTotals } from "./finance-rules";
import { AGE_BUCKETS, ageBucket, type BookPayment } from "./statement-rules";
import { partsState } from "./billing-cycles";
import { streamLabel, streamsOf } from "./queries";

const kampala = (day: string, end = false) => new Date(`${day}T${end ? "23:59:59.999" : "00:00:00"}+03:00`);
const dayOf = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);

/** Income and expenditure on a cash basis between two Kampala days (C-EDU-044): fees received less refunds paid, against expenses. */
export async function incomeStatement(schoolId: string, from: string, to: string) {
  const [pays, refunds, spent] = await Promise.all([
    db.select({ amount: s.payments.amount }).from(s.payments)
      .where(and(eq(s.payments.schoolId, schoolId), inArray(s.payments.status, ["cleared", "refunded"]), gte(s.payments.clearedAt, kampala(from)), lte(s.payments.clearedAt, kampala(to, true)))),
    db.select({ amount: s.refunds.amount }).from(s.refunds)
      .where(and(eq(s.refunds.schoolId, schoolId), eq(s.refunds.status, "paid"), gte(s.refunds.paidAt, kampala(from)), lte(s.refunds.paidAt, kampala(to, true)))),
    db.select().from(s.expenses).where(and(eq(s.expenses.schoolId, schoolId), isNull(s.expenses.voidedAt), gte(s.expenses.spentOn, from), lte(s.expenses.spentOn, to))),
  ]);
  const feesIn = pays.reduce((a, p) => a + p.amount, 0);
  const refunded = refunds.reduce((a, r) => a + r.amount, 0);
  const income = feesIn - refunded;
  const byCategory = groupTotals(spent, (e) => e.category, (e) => e.amount);
  const expenditure = spent.reduce((a, e) => a + e.amount, 0);
  return { feesIn, refunded, income, byCategory, expenditure, surplus: income - expenditure };
}

/** What families still owe, by how late it is, by class and by learner (C-EDU-044). Monthly parts are aged part by part. */
export async function debtors(schoolId: string, today: string) {
  const [rows, streams] = await Promise.all([
    db.select({ i: s.invoices, st: s.students, term: s.terms, streamId: s.enrolments.streamId }).from(s.invoices)
      .innerJoin(s.students, eq(s.students.id, s.invoices.studentId)).innerJoin(s.terms, eq(s.terms.id, s.invoices.termId))
      .leftJoin(s.enrolments, and(eq(s.enrolments.studentId, s.invoices.studentId), eq(s.enrolments.yearId, s.terms.yearId)))
      .where(and(eq(s.invoices.schoolId, schoolId), ne(s.invoices.status, "void"), ne(s.invoices.status, "paid"))),
    streamsOf(schoolId),
  ]);
  const ids = rows.map((r) => r.i.id);
  const [pays, parts] = await Promise.all([
    ids.length ? db.select({ invoiceId: s.payments.invoiceId, amount: s.payments.amount, refunded: s.payments.refunded }).from(s.payments).where(and(inArray(s.payments.invoiceId, ids), eq(s.payments.status, "cleared"))) : Promise.resolve([]),
    ids.length ? db.select().from(s.invoiceInstalments).where(inArray(s.invoiceInstalments.invoiceId, ids)) : Promise.resolve([]),
  ]);
  const paid = new Map<string, number>();
  for (const p of pays) paid.set(p.invoiceId, (paid.get(p.invoiceId) ?? 0) + p.amount - p.refunded);
  const label = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const zero = () => Object.fromEntries(AGE_BUCKETS.map((b) => [b, 0])) as Record<(typeof AGE_BUCKETS)[number], number>;
  const total = zero();
  const byClass = new Map<string, Record<string, number>>();
  const people: { studentId: string; name: string; studentNo: string; cls: string; owed: number; oldest: string; terms: string[] }[] = [];
  for (const r of rows) {
    const got = paid.get(r.i.id) ?? 0;
    const mine = parts.filter((p) => p.invoiceId === r.i.id).sort((a, b) => a.seq - b.seq);
    const pieces = mine.length ? partsState(mine, got, today).filter((p) => p.owed > 0).map((p) => ({ dueOn: p.dueOn, owed: p.owed }))
      : [{ dueOn: String(r.i.dueOn), owed: r.i.amount - r.i.discount - got }].filter((p) => p.owed > 0);
    if (!pieces.length) continue;
    const cls = (r.streamId && label.get(r.streamId)) || "No class";
    const c = byClass.get(cls) ?? zero();
    for (const p of pieces) { const b = ageBucket(p.dueOn, today); total[b] += p.owed; c[b] += p.owed; }
    byClass.set(cls, c);
    const owed = pieces.reduce((a, p) => a + p.owed, 0);
    const prev = people.find((x) => x.studentId === r.st.id);
    const oldest = pieces.map((p) => p.dueOn).sort()[0];
    if (prev) { prev.owed += owed; prev.oldest = [prev.oldest, oldest].sort()[0]; prev.terms.push(`${r.term.name}`); }
    else people.push({ studentId: r.st.id, name: `${r.st.lastName}, ${r.st.firstName}`, studentNo: r.st.studentNo, cls, owed, oldest, terms: [r.term.name] });
  }
  people.sort((a, b) => a.oldest.localeCompare(b.oldest) || b.owed - a.owed);
  return { total, byClass: [...byClass.entries()].map(([name, b]) => ({ name, buckets: b })).sort((a, b) => a.name.localeCompare(b.name)), people, sum: Object.values(total).reduce((a, b) => a + b, 0) };
}

/** Cleared payments between two days, for matching against a bank or mobile money statement. */
export async function bookPayments(schoolId: string, from: string, to: string): Promise<BookPayment[]> {
  const rows = await db.select().from(s.payments)
    .where(and(eq(s.payments.schoolId, schoolId), inArray(s.payments.status, ["cleared", "refunded"]), gte(s.payments.clearedAt, kampala(from)), lte(s.payments.clearedAt, kampala(to, true))));
  return rows.map((p) => ({ id: p.id, receiptNo: p.receiptNo, providerRef: p.providerRef, amount: p.amount, day: p.clearedAt ? dayOf(p.clearedAt) : from, method: p.method }));
}
