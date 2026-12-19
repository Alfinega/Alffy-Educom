import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { PrintButton } from "@/components/print-button";
import { idParam } from "@/lib/ids";
import { receiptSettings, receiptTotals } from "@/lib/receipt-rules";

export const metadata: Metadata = { title: "Receipt" };

const METHOD: Record<string, string> = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", card: "Card", bank: "Bank", cash: "Cash" };

function Row({ l, v, strong }: { l: string; v: string; strong?: boolean }) {
  return <div className={`flex justify-between py-1 ${strong ? "border-t border-stone-300 font-semibold" : ""}`}><span>{l}</span><span className="tabular-nums">{v}</span></div>;
}

/** Printable fee receipt. Finance staff see any receipt of their school; a student or guardian sees only their own. */
export default async function Receipt({ params }: PageProps<"/fees/receipt/[id]">) {
  const ctx = await requireCtx();
  const id = idParam((await params).id);
  const row = await db.select({ p: s.payments, inv: s.invoices, st: s.students, term: s.terms }).from(s.payments)
    .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.students, eq(s.students.id, s.invoices.studentId))
    .innerJoin(s.terms, eq(s.terms.id, s.invoices.termId))
    .where(and(eq(s.payments.id, id), eq(s.payments.schoolId, ctx.school.id))).then((r) => r[0]);
  if (!row || row.p.status !== "cleared" || !row.p.receiptNo) notFound();
  const staff = ctx.perms.has("fees.view") || ctx.perms.has("fees.record") || ctx.perms.has("fees.manage");
  if (!staff && row.st.userId !== ctx.user.id) {
    const guardian = await db.select({ id: s.guardians.id }).from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
      .where(and(eq(s.studentGuardians.studentId, row.st.id), eq(s.guardians.userId, ctx.user.id))).then((r) => r[0]);
    if (!guardian) redirect("/denied");
  }
  const all = await db.select().from(s.payments).where(eq(s.payments.invoiceId, row.inv.id));
  const totals = receiptTotals(row.inv, all, row.p.id)!;
  const layout = receiptSettings(ctx.school.settings.receipt);
  const when = row.p.clearedAt!.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex justify-end print:hidden"><PrintButton /></div>
      <div className="card space-y-4">
        <div className="text-center">
          <div className="text-lg font-semibold">{ctx.school.name}</div>
          {ctx.school.motto && <div className="text-xs italic text-stone-500">{ctx.school.motto}</div>}
          {layout.header && <div className="text-sm">{layout.header}</div>}
          <div className="text-xs text-stone-500">{[ctx.school.address, ctx.school.phone, ctx.school.email].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="flex items-baseline justify-between border-y border-stone-200 py-2">
          <span className="font-semibold">Receipt</span><span className="font-mono">{row.p.receiptNo}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div><div className="label">Student</div>{row.st.firstName} {row.st.lastName}</div>
          <div><div className="label">Admission no.</div>{row.st.admissionNo}</div>
          <div><div className="label">Invoice</div>{row.inv.number} · {row.term.name}</div>
          <div><div className="label">Paid</div>{when}</div>
          <div><div className="label">Method</div>{METHOD[row.p.method] ?? row.p.method}{row.p.providerRef ? ` · ${row.p.providerRef}` : ""}</div>
        </div>
        <div className="text-sm">
          {layout.showLines && row.inv.lines.map((l) => <Row key={l.name} l={l.name} v={formatUGX(l.amount)} />)}
          {layout.showLines && row.inv.discount > 0 && <Row l="Discount" v={`-${formatUGX(row.inv.discount)}`} />}
          {layout.showLines && <Row l="Total due" v={formatUGX(totals.due)} strong />}
          <Row l="Amount received" v={formatUGX(row.p.amount)} strong />
          {layout.showBalance && <Row l="Paid to date" v={formatUGX(totals.paidToDate)} />}
          {layout.showBalance && <Row l={totals.overpaid ? "Paid in advance" : "Balance"} v={formatUGX(totals.overpaid || totals.balance)} />}
        </div>
        {layout.footer && <p className="border-t border-stone-200 pt-2 text-center text-xs text-stone-500">{layout.footer}</p>}
      </div>
    </div>
  );
}
