import { and, count, desc, eq, gte, lt, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { ApiError, api, list, page, uuidParam } from "@/lib/api/http";

const day = (v: string | null, name: string) => {
  if (!v) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ApiError(422, "invalid_request", `${name} must be YYYY-MM-DD.`);
  return new Date(`${v}T00:00:00+03:00`);
};

/** GET /api/v1/payments?from=&to=&invoiceId=&status= — fee payments, newest first. */
export const GET = api("fees:read", async (_req, { ctx, url }) => {
  const q = url.searchParams, p = page(url);
  const where: SQL[] = [eq(s.payments.schoolId, ctx.school.id)];
  const from = day(q.get("from"), "from"), to = day(q.get("to"), "to"), invoiceId = uuidParam(q.get("invoiceId"), "invoiceId");
  if (from) where.push(gte(s.payments.createdAt, from));
  if (to) where.push(lt(s.payments.createdAt, new Date(to.getTime() + 86_400_000)));
  if (invoiceId) where.push(eq(s.payments.invoiceId, invoiceId));
  const status = q.get("status");
  if (status && (s.paymentStatus.enumValues as string[]).includes(status)) where.push(eq(s.payments.status, status as typeof s.payments.$inferSelect.status));
  const [rows, [{ n }]] = await Promise.all([
    db.select().from(s.payments).where(and(...where)).orderBy(desc(s.payments.createdAt)).limit(p.limit).offset(p.offset),
    db.select({ n: count() }).from(s.payments).where(and(...where)),
  ]);
  return list(rows.map((r) => ({ id: r.id, invoiceId: r.invoiceId, amount: r.amount, currency: ctx.school.currency, method: r.method, status: r.status, receiptNo: r.receiptNo, providerRef: r.providerRef, clearedAt: r.clearedAt, createdAt: r.createdAt })), p, n);
});
