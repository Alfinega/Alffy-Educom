import { and, desc, eq, gt, gte, isNull, lte, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { byMonth, monthRange } from "./tax-rules";

/** The expenses in one month that had tax withheld (C-EDU-045), oldest first, with the totals owed to URA. */
export async function whtForMonth(schoolId: string, ym: string) {
  const { from, to } = monthRange(ym);
  const rows = await db.select({ id: s.expenses.id, spentOn: s.expenses.spentOn, paidTo: s.expenses.paidTo, description: s.expenses.description, reference: s.expenses.reference,
    amount: s.expenses.amount, rate: s.expenses.whtRate, withheld: s.expenses.whtAmount })
    .from(s.expenses)
    .where(and(eq(s.expenses.schoolId, schoolId), isNull(s.expenses.voidedAt), gt(s.expenses.whtAmount, 0), gte(s.expenses.spentOn, from), lte(s.expenses.spentOn, to)))
    .orderBy(s.expenses.spentOn, s.expenses.createdAt);
  const list = rows.map((r) => ({ ...r, rate: Number(r.rate), net: r.amount - r.withheld }));
  return { rows: list, gross: list.reduce((a, r) => a + r.amount, 0), withheld: list.reduce((a, r) => a + r.withheld, 0) };
}

/** Tax withheld in each of the last months that had any, newest first. */
export async function whtMonths(schoolId: string, limit = 12) {
  const rows = await db.select({ month: sql<string>`to_char(${s.expenses.spentOn}, 'YYYY-MM')`, amount: s.expenses.amount, withheld: s.expenses.whtAmount })
    .from(s.expenses).where(and(eq(s.expenses.schoolId, schoolId), isNull(s.expenses.voidedAt), gt(s.expenses.whtAmount, 0)));
  return byMonth(rows, (r) => ({ gross: r.amount, tax: r.withheld })).slice(0, limit);
}

/** VAT on EDUCOM's own invoices to schools, by the month each invoice was issued (Kampala time). Void invoices are left out. */
export async function platformVatMonths(limit = 12) {
  const rows = await db.select({ month: sql<string>`to_char(${s.platformInvoices.createdAt} at time zone 'Africa/Kampala', 'YYYY-MM')`,
    amount: s.platformInvoices.amount, vat: s.platformInvoices.vatAmount })
    .from(s.platformInvoices).where(ne(s.platformInvoices.status, "void")).orderBy(desc(s.platformInvoices.createdAt));
  return byMonth(rows, (r) => ({ gross: r.amount, tax: r.vat })).slice(0, limit);
}

/** EDUCOM's invoices issued in one month, for its VAT return. */
export async function platformVatForMonth(ym: string) {
  return db.select({ number: s.platformInvoices.number, school: s.schools.name, tin: sql<string | null>`${s.schools.settings}->'tax'->>'tin'`, issued: sql<string>`to_char(${s.platformInvoices.createdAt} at time zone 'Africa/Kampala', 'YYYY-MM-DD')`,
    subtotal: s.platformInvoices.subtotal, rate: s.platformInvoices.vatRate, vat: s.platformInvoices.vatAmount, total: s.platformInvoices.amount, status: s.platformInvoices.status })
    .from(s.platformInvoices).innerJoin(s.schools, eq(s.schools.id, s.platformInvoices.schoolId))
    .where(and(ne(s.platformInvoices.status, "void"), sql`to_char(${s.platformInvoices.createdAt} at time zone 'Africa/Kampala', 'YYYY-MM') = ${ym}`))
    .orderBy(s.platformInvoices.createdAt);
}
