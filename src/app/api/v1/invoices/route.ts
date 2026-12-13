import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { api, list, page, uuidParam } from "@/lib/api/http";
import { paidByInvoice } from "@/lib/fees";

/** GET /api/v1/invoices?termId=&studentId=&status= — amounts in whole units of the school currency (UGX). */
export const GET = api("fees:read", async (_req, { ctx, url }) => {
  const q = url.searchParams, p = page(url);
  const where: SQL[] = [eq(s.invoices.schoolId, ctx.school.id)];
  const termId = uuidParam(q.get("termId"), "termId"), studentId = uuidParam(q.get("studentId"), "studentId");
  if (termId) where.push(eq(s.invoices.termId, termId));
  if (studentId) where.push(eq(s.invoices.studentId, studentId));
  const status = q.get("status");
  if (status && (s.invoiceStatus.enumValues as string[]).includes(status)) where.push(eq(s.invoices.status, status as typeof s.invoices.$inferSelect.status));
  const [rows, [{ n }]] = await Promise.all([
    db.select().from(s.invoices).where(and(...where)).orderBy(desc(s.invoices.createdAt)).limit(p.limit).offset(p.offset),
    db.select({ n: count() }).from(s.invoices).where(and(...where)),
  ]);
  const paid = await paidByInvoice(rows.map((r) => r.id));
  return list(rows.map((r) => {
    const due = r.amount - r.discount, got = paid.get(r.id) ?? 0;
    return { id: r.id, number: r.number, studentId: r.studentId, termId: r.termId, currency: ctx.school.currency, lines: r.lines, amount: r.amount, discount: r.discount, paid: got, balance: Math.max(0, due - got), dueOn: r.dueOn, status: r.status, createdAt: r.createdAt };
  }), p, n);
});
