import { valueLabel } from "@/lib/i18n-format";
import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { campusesOf, currentTerm, levelsOf, termsOf, todayUG } from "@/lib/queries";
import { ledgerBalances, paidByInvoice, partsByInvoice } from "@/lib/fees";
import { PartsLine } from "@/components/parts-line";
import { formatUGX } from "@/lib/money";
import { ActionForm, Submit } from "@/components/action-form";
import { addFeeItem, removeFeeItem, generateTermInvoices, confirmPayment, settleNow } from "./actions";
import { PaymentForm } from "./payment-form";
import { methodsAccepted } from "@/lib/school-prefs";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Fees") };
}

const METHOD = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", card: "Card", bank: "Bank", cash: "Cash" };
const TABS = ["invoices", "payments", "structure", "escrow"] as const;
const TAB_LABEL: Record<(typeof TABS)[number], string> = { invoices: "Invoices", payments: "Payments", structure: "Fee structure", escrow: "Escrow" };

export default async function Fees({ searchParams }: PageProps<"/fees">) {
  const { t } = await getT();
  const ctx = await requirePage("fees.view", "fees.record");
  const sp = await searchParams;
  const tab = TABS.find((t) => t === sp.tab) ?? "invoices";
  const [terms, cur, levels, campuses] = await Promise.all([termsOf(ctx.school.id), currentTerm(ctx.school.id), levelsOf(ctx.school.id), campusesOf(ctx.school.id)]);
  const termId = typeof sp.term === "string" ? sp.term : cur?.id ?? "";
  const term = terms.find((t) => t.id === termId);
  const manage = ctx.perms.has("fees.manage");
  const record = ctx.perms.has("fees.record");
  const q = (t: string) => `?tab=${t}&term=${termId}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="h1">{t("Fees")}</h1><p className="muted">{t("Amounts in")}{" "}{ctx.school.currency}{t(". School fees are collected into EDUCOM escrow and paid to the school the next working day after they clear.")}</p></div>
        <form className="flex gap-2">
          <input type="hidden" name="tab" value={tab} />
          <select name="term" defaultValue={termId} className="input w-auto">{terms.map((t) => <option key={t.id} value={t.id}>{t.name} {t.year}</option>)}</select>
          <button className="btn-secondary">{t("Go")}</button>
        </form>
      </div>
      <nav className="flex gap-1 border-b border-stone-200">
        {TABS.map((tb) => <Link key={tb} href={q(tb)} className={`border-b-2 px-3 py-2 text-sm ${tb === tab ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-stone-500"}`}>{t(TAB_LABEL[tb])}</Link>)}
      </nav>

      {tab === "invoices" && term && <Invoices schoolId={ctx.school.id} termId={term.id} record={record} manage={manage} />}
      {tab === "payments" && <Payments schoolId={ctx.school.id} manage={manage} />}
      {tab === "structure" && term && (
        <Structure schoolId={ctx.school.id} termId={term.id} levels={levels.map((l) => ({ id: l.id, name: l.name }))} manage={manage} editable={term.isActive} />
      )}
      {tab === "escrow" && <Escrow schoolId={ctx.school.id} manage={manage} />}
    </div>
  );

  async function Invoices({ schoolId, termId, record, manage }: { schoolId: string; termId: string; record: boolean; manage: boolean }) {
  const { t } = await getT();
    const rows = await db.select({ i: s.invoices, st: s.students }).from(s.invoices).innerJoin(s.students, eq(s.students.id, s.invoices.studentId))
      .where(and(eq(s.invoices.schoolId, schoolId), eq(s.invoices.termId, termId))).orderBy(s.students.lastName);
    const [paid, parts] = await Promise.all([paidByInvoice(rows.map((r) => r.i.id)), partsByInvoice(rows.map((r) => r.i.id))]);
    const today = todayUG();
    const billed = rows.reduce((a, r) => a + r.i.amount - r.i.discount, 0);
    const collected = [...paid.values()].reduce((a, b) => a + b, 0);
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {[["Billed", billed], ["Collected", collected], ["Outstanding", billed - collected]].map(([l, v]) => (
            <div key={l as string} className="card py-4"><div className="text-xs uppercase tracking-wide text-stone-500">{t(l as string)}</div><div className="mt-1 text-xl font-semibold tabular-nums">{formatUGX(v as number, ctx.school.currency)}</div></div>
          ))}
        </div>
        {manage && (
          <ActionForm action={generateTermInvoices} className="card flex flex-wrap items-end gap-3">
            <input type="hidden" name="termId" value={termId} />
            <div><label className="label">{t("Due date")}</label><input type="date" name="dueOn" className="input w-auto" required /></div>
            <Submit className="btn-secondary">{t("Generate invoices for enrolled students")}</Submit>
          </ActionForm>
        )}
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>{t("Invoice")}</th><th>{t("Student")}</th><th>{t("Amount")}</th><th>{t("Discount")}</th><th>{t("Paid")}</th><th>{t("Balance")}</th><th>{t("Status")}</th>{record && <th>{t("Take payment")}</th>}</tr></thead>
            <tbody>
              {rows.map(({ i, st }) => {
                const due = i.amount - i.discount; const p = paid.get(i.id) ?? 0;
                return (
                  <tr key={i.id}>
                    <td className="font-mono text-xs">{i.number}</td>
                    <td><Link href={`/students/${st.id}?tab=finance`} className="hover:underline">{st.firstName} {st.lastName}</Link></td>
                    <td className="tabular-nums">{formatUGX(i.amount, ctx.school.currency)}</td>
                    <td className="tabular-nums">{i.discount ? formatUGX(i.discount, ctx.school.currency) : "–"}</td>
                    <td className="tabular-nums">{formatUGX(p, ctx.school.currency)}</td>
                    <td className="font-medium tabular-nums">{formatUGX(due - p, ctx.school.currency)}</td>
                    <td><span className="badge">{t(valueLabel(i.status))}</span><PartsLine parts={parts.get(i.id)} paid={p} today={today} /></td>
                    {record && <td>{due - p > 0 && i.status !== "void" ? <PaymentForm invoiceId={i.id} balance={due - p} methods={methodsAccepted(ctx.school.settings)} /> : null}</td>}
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={8} className="py-8 text-center text-stone-500">{t("No invoices for this term yet.")}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  async function Payments({ schoolId, manage }: { schoolId: string; manage: boolean }) {
  const { t } = await getT();
  const loc = await getLoc();
    const rows = await db.select({ p: s.payments, inv: s.invoices.number, st: s.students }).from(s.payments)
      .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.students, eq(s.students.id, s.invoices.studentId))
      .where(eq(s.payments.schoolId, schoolId)).orderBy(desc(s.payments.createdAt)).limit(100);
    return (
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("When")}</th><th>{t("Student")}</th><th>{t("Invoice")}</th><th>{t("Method")}</th><th>{t("Amount")}</th><th>{t("Receipt")}</th><th>{t("Status")}</th>{manage && <th />}</tr></thead>
          <tbody>
            {rows.map(({ p, inv, st }) => (
              <tr key={p.id}>
                <td className="text-xs">{p.createdAt.toLocaleString(loc, { timeZone: "Africa/Kampala", dateStyle: "short", timeStyle: "short" })}</td>
                <td>{st.firstName} {st.lastName}</td>
                <td className="font-mono text-xs">{inv}</td>
                <td>{METHOD[p.method]}{p.payerPhone && <div className="text-xs text-stone-500">{p.payerPhone}</div>}</td>
                <td className="tabular-nums">{formatUGX(p.amount, ctx.school.currency)}</td>
                <td className="font-mono text-xs">{p.receiptNo ? <Link href={`/fees/receipt/${p.id}`} className="underline">{p.receiptNo}</Link> : "–"}</td>
                <td><span className="badge">{t(valueLabel(p.status))}</span></td>
                {manage && <td>{p.status === "pending" && (
                  <form action={confirmPayment} className="flex gap-1">
                    <input type="hidden" name="id" value={p.id} />
                    <button className="btn btn-sm" name="outcome" value="clear" title={t("Use when the provider confirms outside the callback")}>{t("Confirm")}</button>
                    <button className="btn-secondary btn-sm" name="outcome" value="fail">{t("Failed")}</button>
                  </form>
                )}</td>}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="py-8 text-center text-stone-500">{t("No payments yet.")}</td></tr>}
          </tbody>
        </table>
      </div>
    );
  }

  async function Structure({ schoolId, termId, levels, manage, editable }: { schoolId: string; termId: string; levels: { id: string; name: string }[]; manage: boolean; editable: boolean }) {
  const { t } = await getT();
    const items = await db.select().from(s.feeItems).where(and(eq(s.feeItems.schoolId, schoolId), eq(s.feeItems.termId, termId)));
    const lvl = new Map(levels.map((l) => [l.id, l.name]));
    const cmp = new Map(campuses.map((c) => [c.id, c.name]));
    const many = campuses.length > 1;
    return (
      <div className="space-y-4">
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>{t("Item")}</th><th>{t("Applies to")}</th><th>{t("Student type")}</th><th>{t("Amount")}</th>{manage && <th />}</tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="font-medium">{i.name}</td><td>{i.levelId ? lvl.get(i.levelId) : t("All classes")}{many && <span className="muted text-xs"> · {i.campusId ? cmp.get(i.campusId) : t("every campus")}</span>}</td><td>{i.studentType ? t(valueLabel(i.studentType)) : t("All")}</td>
                  <td className="tabular-nums">{formatUGX(i.amount, ctx.school.currency)}</td>
                  {manage && <td>{editable && <form action={removeFeeItem}><input type="hidden" name="id" value={i.id} /><button className="text-xs text-red-600">{t("Remove")}</button></form>}</td>}
                </tr>
              ))}
              {!items.length && <tr><td colSpan={5} className="py-8 text-center text-stone-500">{t("No fee items for this term.")}</td></tr>}
            </tbody>
          </table>
        </div>
        {manage && editable && (
          <ActionForm action={addFeeItem} resetOnSuccess className="card flex flex-wrap items-end gap-3">
            <input type="hidden" name="termId" value={termId} />
            <div><label className="label">{t("Item")}</label><input name="name" className="input" placeholder={t("e.g. Tuition")} required /></div>
            <div><label className="label">{t("Class")}</label><select name="levelId" className="input w-auto"><option value="">{t("All classes")}</option>{levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
            {many && <div><label className="label">{t("Campus")}</label><select name="campusId" className="input w-auto"><option value="">{t("Every campus")}</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
            <div><label className="label">{t("Student type")}</label><select name="studentType" className="input w-auto"><option value="">{t("All")}</option><option value="day">{t("Day")}</option><option value="boarding">{t("Boarding")}</option></select></div>
            <div><label className="label">{t("Amount (")}{ctx.school.currency})</label><input name="amount" type="number" min={1} step={1} className="input w-36" required /></div>
            <Submit>{t("Add item")}</Submit>
          </ActionForm>
        )}
      </div>
    );
  }

  async function Escrow({ schoolId, manage }: { schoolId: string; manage: boolean }) {
  const { t } = await getT();
    const [bal, settlements] = await Promise.all([
      ledgerBalances(schoolId),
      db.select().from(s.settlements).where(eq(s.settlements.schoolId, schoolId)).orderBy(desc(s.settlements.createdAt)).limit(20),
    ]);
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="card"><div className="text-xs uppercase tracking-wide text-stone-500">{t("Held in escrow")}</div><div className="mt-1 text-2xl font-semibold">{formatUGX(bal.escrow, ctx.school.currency)}</div></div>
          <div className="card"><div className="text-xs uppercase tracking-wide text-stone-500">{t("Owed to school")}</div><div className="mt-1 text-2xl font-semibold">{formatUGX(bal.owedToSchool, ctx.school.currency)}</div></div>
        </div>
        <p className="muted">{t("Balances are calculated from the double-entry ledger, never stored. Assumption: until EDUCOM holds a Bank of Uganda licence, escrow runs through a licensed partner's collection account (decision 14 is still open).")}</p>
        {manage && (
          <ActionForm action={settleNow} className="card flex items-center justify-between gap-4">
            <p className="text-sm">{t("Create a settlement for every payment that cleared at least one working day ago.")}</p>
            <Submit>{t("Run settlement")}</Submit>
          </ActionForm>
        )}
        <div className="card p-0">
          <table className="table"><thead><tr><th>{t("Date")}</th><th>{t("Amount")}</th><th>{t("Status")}</th></tr></thead>
            <tbody>
              {settlements.map((x) => <tr key={x.id}><td>{x.scheduledFor}</td><td className="tabular-nums">{formatUGX(x.amount, ctx.school.currency)}</td><td><span className="badge">{t(valueLabel(x.status))}</span></td></tr>)}
              {!settlements.length && <tr><td colSpan={3} className="py-6 text-center text-stone-500">{t("No settlements yet.")}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
}
