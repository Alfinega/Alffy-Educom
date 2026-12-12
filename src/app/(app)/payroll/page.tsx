import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { todayUG } from "@/lib/queries";
import { QuickForm, RowAction } from "@/components/quick-form";
import { advanceRun, createRun } from "./actions";

export const metadata: Metadata = { title: "Payroll" };

export default async function Payroll({ searchParams }: PageProps<"/payroll">) {
  const ctx = await requirePage("payroll.manage", "payroll.approve");
  const sp = await searchParams;
  const runs = await db.select().from(s.payrollRuns).where(eq(s.payrollRuns.schoolId, ctx.school.id)).orderBy(desc(s.payrollRuns.month));
  const runId = typeof sp.run === "string" ? sp.run : runs[0]?.id;
  const run = runs.find((r) => r.id === runId);
  const slips = run ? await db.select().from(s.payslips).where(eq(s.payslips.runId, run.id)).orderBy(s.payslips.name) : [];
  const people = new Map((await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, runs.flatMap((r) => [r.financeBy, r.adminBy]).filter(Boolean).concat("00000000-0000-0000-0000-000000000000") as string[]))).map((u) => [u.id, u.name]));
  const sum = (k: "gross" | "paye" | "nssfEmployee" | "nssfEmployer" | "net") => slips.reduce((a, x) => a + x[k], 0);
  const canManage = ctx.perms.has("payroll.manage"), canApprove = ctx.perms.has("payroll.approve");

  return (
    <div className="space-y-6">
      <div><h1 className="h1">Payroll</h1>
        <p className="muted">PAYE uses the July 2026 resident bands; NSSF is 5% from the employee and 10% from the school. Approval: Finance HOD, then Institution Admin.</p></div>
      {canManage && <QuickForm action={createRun} title="Run payroll" submit="Create draft" cols={3} fields={[{ name: "month", label: "Month", type: "month", required: true, defaultValue: todayUG().slice(0, 7) }]} />}
      <nav className="flex flex-wrap gap-2">{runs.map((r) => <Link key={r.id} href={`/payroll?run=${r.id}`} className={r.id === runId ? "btn btn-sm" : "btn-secondary btn-sm"}>{r.month} · {r.status.replace("_", " ")}</Link>)}</nav>
      {run && (<>
        <div className="grid gap-3 sm:grid-cols-5">
          {([["Gross", sum("gross")], ["PAYE to URA", sum("paye")], ["NSSF (5%+10%)", sum("nssfEmployee") + sum("nssfEmployer")], ["Net pay", sum("net")], ["Cost to school", sum("gross") + sum("nssfEmployer")]] as const).map(([l, v]) => (
            <div key={l} className="card"><div className="text-xs uppercase text-stone-500">{l}</div><div className="text-lg font-semibold">{formatUGX(v)}</div></div>
          ))}
        </div>
        <div className="card flex flex-wrap items-center gap-2">
          <span className="badge">{run.status.replace("_", " ")}</span>
          {run.financeBy && <span className="text-xs text-stone-500">Finance: {people.get(run.financeBy)}</span>}
          {run.adminBy && <span className="text-xs text-stone-500">Admin: {people.get(run.adminBy)}</span>}
          <span className="flex-1" />
          {run.status === "draft" && canManage && (<>
            <RowAction action={advanceRun} hidden={{ id: run.id, step: "recalculate" }} label="Recalculate" />
            <RowAction action={advanceRun} hidden={{ id: run.id, step: "finance" }} label="Approve (finance)" className="btn btn-sm" />
            <RowAction action={advanceRun} hidden={{ id: run.id, step: "delete" }} label="Delete draft" />
          </>)}
          {run.status === "finance_approved" && canApprove && <RowAction action={advanceRun} hidden={{ id: run.id, step: "admin" }} label="Final approval" className="btn btn-sm" />}
          {run.status === "approved" && canManage && <RowAction action={advanceRun} hidden={{ id: run.id, step: "paid" }} label="Mark as paid" className="btn btn-sm" />}
          {(run.status === "approved" || run.status === "paid") && (<>
            <a className="btn-secondary btn-sm" href={`/api/payroll/${run.id}?type=bank`}>Bank file (CSV)</a>
            <a className="btn-secondary btn-sm" href={`/api/payroll/${run.id}?type=mobile_money`}>Mobile money file (CSV)</a>
          </>)}
        </div>
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Staff</th><th className="text-right">Gross</th><th className="text-right">PAYE</th><th className="text-right">NSSF 5%</th><th className="text-right">Other</th><th className="text-right">Net</th><th>Pay to</th><th /></tr></thead>
            <tbody>{slips.map((x) => (
              <tr key={x.id}><td className="font-medium">{x.name}</td><td className="text-right">{formatUGX(x.gross)}</td><td className="text-right">{formatUGX(x.paye)}</td>
                <td className="text-right">{formatUGX(x.nssfEmployee)}</td><td className="text-right">{formatUGX(x.otherDeductions.reduce((a, d) => a + d.amount, 0))}</td>
                <td className="text-right font-semibold">{formatUGX(x.net)}</td><td className="text-xs">{x.payMethod.replace("_", " ")} {x.payTo}</td>
                <td><Link className="text-xs text-brand-700" href={`/payroll/slip/${x.id}`}>Payslip</Link></td></tr>
            ))}</tbody>
          </table>
          {!slips.length && <p className="muted">No staff with a salary on record. Add basic salaries in HR first.</p>}
        </div>
      </>)}
    </div>
  );
}
