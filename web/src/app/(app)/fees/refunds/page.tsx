import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { refundable } from "@/lib/refund-rules";
import { AskRefund, DecideRefund, MarkPaid } from "./forms";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Refunds") };
}
const METHOD: Record<string, string> = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", card: "Card", bank: "Bank", cash: "Cash" };
const STATUS = { requested: "Waiting for approval", approved: "Approved, to pay", paid: "Paid back", rejected: "Turned down" } as const;

/** Refunds from cleared fee payments: one person asks, another approves, then it is paid back and recorded (C-EDU-042). */
export default async function Refunds({ searchParams }: PageProps<"/fees/refunds">) {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("fees.view", "fees.manage");
  const manage = ctx.perms.has("fees.manage");
  const sp = await searchParams;
  const q = typeof sp.receipt === "string" ? sp.receipt.trim().slice(0, 40) : "";
  const [rows, found] = await Promise.all([
    db.select({ r: s.refunds, p: s.payments, st: s.students, who: s.users.name }).from(s.refunds)
      .innerJoin(s.payments, eq(s.payments.id, s.refunds.paymentId)).innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.students, eq(s.students.id, s.invoices.studentId))
      .leftJoin(s.users, eq(s.users.id, s.refunds.requestedBy))
      .where(eq(s.refunds.schoolId, ctx.school.id)).orderBy(desc(s.refunds.createdAt)).limit(100),
    manage && q ? db.select({ p: s.payments, st: s.students, inv: s.invoices.number }).from(s.payments)
      .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.students, eq(s.students.id, s.invoices.studentId))
      .where(and(eq(s.payments.schoolId, ctx.school.id), eq(s.payments.status, "cleared"), or(eq(s.payments.receiptNo, q.toUpperCase()), ilike(s.payments.providerRef, q), eq(s.invoices.number, q.toUpperCase())))).limit(10) : Promise.resolve([]),
  ]);
  const earlier = found.length ? await db.select({ paymentId: s.refunds.paymentId, amount: s.refunds.amount, status: s.refunds.status }).from(s.refunds).where(eq(s.refunds.schoolId, ctx.school.id)) : [];
  return (
    <div className="space-y-6">
      <div><Link href="/fees" className="text-sm text-stone-500">{t("← Fees")}</Link>
        <h1 className="h1">{t("Refunds")}</h1>
        <p className="muted">{t("Paying money back from a cleared fee payment. One person asks and another approves; then the bursar pays it back and marks it paid. EDUCOM doesn't send refunds by mobile money yet, so they are paid by hand.")}</p></div>
      {manage && (
        <section className="card space-y-3">
          <form className="flex flex-wrap items-end gap-2"><div><label className="label" htmlFor="rf-q">{t("Find a payment")}</label><input id="rf-q" name="receipt" defaultValue={q} className="input" placeholder={t("Receipt, invoice or transaction no.")} /></div><button className="btn-secondary">{t("Find")}</button></form>
          {q && !found.length && <p className="muted text-sm">{t("No cleared payment matches.")}</p>}
          {found.map(({ p, st, inv }) => { const left = refundable(p.amount, earlier.filter((e) => e.paymentId === p.id)); return (
            <div key={p.id} className="space-y-2 border-t border-stone-100 pt-3">
              <p className="text-sm"><b>{p.receiptNo}</b> · {st.firstName} {st.lastName}{" "}{t("· invoice")}{" "}{inv} · {formatUGX(p.amount, ctx.school.currency)} by {METHOD[p.method]} · {formatUGX(left, ctx.school.currency)}{" "}{t("can still be refunded")}</p>
              {left > 0 ? <AskRefund cur={ctx.school.currency} paymentId={p.id} left={left} /> : <p className="muted text-sm">{t("Nothing left to refund on this payment.")}</p>}
            </div>
          ); })}
        </section>
      )}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("Asked")}</th><th>{t("Learner")}</th><th>{t("Receipt")}</th><th className="text-right">{t("Amount")}</th><th>{t("Pay back by")}</th><th>{t("Reason")}</th><th>{t("Status")}</th><th /></tr></thead>
          <tbody>{rows.map(({ r, p, st, who }) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap text-xs">{r.createdAt.toLocaleDateString(loc, { timeZone: "Africa/Kampala" })}<div className="text-stone-500">{who ?? ""}</div></td>
              <td className="text-sm">{st.firstName} {st.lastName}</td><td className="font-mono text-xs">{p.receiptNo}</td>
              <td className="text-right tabular-nums">{formatUGX(r.amount, ctx.school.currency)}</td><td className="text-sm">{METHOD[r.payoutMethod]}</td>
              <td className="text-sm">{r.reason}{r.rejectReason ? <div className="text-xs text-red-700">{t("Turned down:")}{" "}{r.rejectReason}</div> : null}{r.payoutRef ? <div className="text-xs text-stone-500">{t("Ref")}{" "}{r.payoutRef}</div> : null}</td>
              <td className="text-sm">{STATUS[r.status]}{r.status === "paid" && <div className="text-xs text-stone-500">{r.fromEscrow ? "from escrow" : t("by the school")}</div>}</td>
              <td>{manage && r.status === "requested" && r.requestedBy !== ctx.user.id && <DecideRefund id={r.id} />}{manage && r.status === "requested" && r.requestedBy === ctx.user.id && <span className="text-xs text-stone-500">{t("Needs someone else to approve")}</span>}{manage && r.status === "approved" && <MarkPaid id={r.id} />}</td>
            </tr>
          ))}{!rows.length && <tr><td colSpan={8} className="py-8 text-center text-stone-500">{t("No refunds yet.")}</td></tr>}</tbody>
        </table>
      </div>
    </div>
  );
}
