import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { currentTerm, todayUG } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { debtors, incomeStatement } from "@/lib/statements";
import { AGE_BUCKETS } from "@/lib/statement-rules";
import { ChartCard, StatTile, TableView } from "@/components/charts";

export const metadata: Metadata = { title: "Financial statements" };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Income and expenditure for a period, and what families still owe by how late it is (C-EDU-044). */
export default async function Statements({ searchParams }: PageProps<"/fees/statements">) {
  const ctx = await requirePage("fees.view");
  const sp = await searchParams;
  const today = todayUG();
  const term = await currentTerm(ctx.school.id);
  const from = typeof sp.from === "string" && DAY.test(sp.from) ? sp.from : term?.startsOn ?? `${today.slice(0, 4)}-01-01`;
  const to = typeof sp.to === "string" && DAY.test(sp.to) && sp.to >= from ? sp.to : today;
  const [inc, debt] = await Promise.all([incomeStatement(ctx.school.id, from, to), debtors(ctx.school.id, today)]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Link href="/fees" className="text-sm text-stone-500">← Fees</Link><h1 className="h1">Financial statements</h1>
          <p className="muted">Amounts in {ctx.school.currency}, counted when money actually came in or went out.</p></div>
        <div className="flex flex-wrap gap-2">
          <form className="flex flex-wrap items-end gap-2">
            <div><label className="label" htmlFor="st-from">From</label><input id="st-from" type="date" name="from" defaultValue={from} className="input w-auto" /></div>
            <div><label className="label" htmlFor="st-to">To</label><input id="st-to" type="date" name="to" defaultValue={to} className="input w-auto" /></div>
            <button className="btn-secondary">Show</button>
          </form>
          <a className="btn-secondary self-end" href={`/api/fees/statements?from=${from}&to=${to}`}>Download (Excel)</a>
        </div>
      </div>
      <ChartCard title={`Income and expenditure, ${from} to ${to}`}>
        <table className="table text-sm"><tbody>
          <tr><td>Fees received</td><td className="text-right tabular-nums">{formatUGX(inc.feesIn, ctx.school.currency)}</td></tr>
          <tr><td>Less refunds paid</td><td className="text-right tabular-nums">({formatUGX(inc.refunded, ctx.school.currency)})</td></tr>
          <tr className="font-medium"><td>Income</td><td className="text-right tabular-nums">{formatUGX(inc.income, ctx.school.currency)}</td></tr>
          {inc.byCategory.map((c) => <tr key={c.name}><td className="pl-6">{c.name}</td><td className="text-right tabular-nums">({formatUGX(c.total, ctx.school.currency)})</td></tr>)}
          <tr className="font-medium"><td>Expenditure</td><td className="text-right tabular-nums">({formatUGX(inc.expenditure, ctx.school.currency)})</td></tr>
          <tr className="font-semibold"><td>{inc.surplus >= 0 ? "Surplus" : "Deficit"}</td><td className="text-right tabular-nums">{formatUGX(Math.abs(inc.surplus), ctx.school.currency)}</td></tr>
        </tbody></table>
      </ChartCard>
      <div className="grid gap-3 sm:grid-cols-5">{AGE_BUCKETS.map((b) => <StatTile key={b} label={b} value={formatUGX(debt.total[b], ctx.school.currency)} />)}</div>
      <ChartCard title="Still owed by class" sub={`${formatUGX(debt.sum, ctx.school.currency)} in all, as of ${today}. Monthly parts count from each part's own date.`}>
        <TableView head={["Class", ...AGE_BUCKETS]} rows={debt.byClass.map((c) => [c.name, ...AGE_BUCKETS.map((b) => formatUGX(c.buckets[b] ?? 0, ctx.school.currency))])} />
      </ChartCard>
      <ChartCard title="Families who owe" sub="Oldest debt first.">
        <TableView head={["Learner", "Student no", "Class", "Owed", "Oldest due", "Terms"]} rows={debt.people.slice(0, 100).map((p) => [p.name, p.studentNo, p.cls, formatUGX(p.owed, ctx.school.currency), p.oldest, p.terms.join(", ")])} />
      </ChartCard>
    </div>
  );
}
