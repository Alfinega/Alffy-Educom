import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { campusesOf, todayUG } from "@/lib/queries";
import { campusTotals } from "@/lib/payroll-campus";
import { QuickForm, RowAction } from "@/components/quick-form";
import { advanceRun, createRun } from "./actions";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Payroll") };
}

export default async function Payroll({ searchParams }: PageProps<"/payroll">) {
  const { t } = await getT();
  const ctx = await requirePage("payroll.manage", "payroll.approve");
  requireModule(ctx, "payroll");
  const sp = await searchParams;
  const runs = await db.select().from(s.payrollRuns).where(eq(s.payrollRuns.schoolId, ctx.school.id)).orderBy(desc(s.payrollRuns.month));
  const runId = typeof sp.run === "string" ? sp.run : runs[0]?.id;
  const run = runs.find((r) => r.id === runId);
  const allSlips = run ? await db.select({ p: s.payslips, campusId: s.memberships.campusId }).from(s.payslips).innerJoin(s.memberships, eq(s.memberships.id, s.payslips.membershipId))
    .where(eq(s.payslips.runId, run.id)).orderBy(s.payslips.name) : [];
  // One payroll per school (one approval, one bank file); with several campuses it is broken down and can be filtered by campus.
  const campuses = await campusesOf(ctx.school.id);
  const multi = campuses.length > 1;
  const campusFilter = multi && typeof sp.campus === "string" ? sp.campus : "";
  const slips = allSlips.filter((x) => !campusFilter || (campusFilter === "none" ? x.campusId === null : x.campusId === campusFilter)).map((x) => x.p);
  const byCampus = campusTotals(allSlips.map((x) => ({ campusId: x.campusId, gross: x.p.gross, net: x.p.net, employer: x.p.nssfEmployer })), campuses);
  const people = new Map((await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, runs.flatMap((r) => [r.financeBy, r.adminBy]).filter(Boolean).concat("00000000-0000-0000-0000-000000000000") as string[]))).map((u) => [u.id, u.name]));
  const sum = (k: "gross" | "paye" | "nssfEmployee" | "nssfEmployer" | "net") => slips.reduce((a, x) => a + x[k], 0);
  const canManage = ctx.perms.has("payroll.manage"), canApprove = ctx.perms.has("payroll.approve");

  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Payroll")}</h1>
        <p className="muted">{t("PAYE uses the July 2026 resident bands; NSSF is 5% from the employee and 10% from the school. Approval: Finance HOD, then Institution Admin.")}</p></div>
      {canManage && <QuickForm action={createRun} title={t("Run payroll")} submit={t("Create draft")} cols={3} fields={[{ name: "month", label: t("Month"), type: "month", required: true, defaultValue: todayUG().slice(0, 7) }]} />}
      <nav className="flex flex-wrap gap-2">{runs.map((r) => <Link key={r.id} href={`/payroll?run=${r.id}`} className={r.id === runId ? "btn btn-sm" : "btn-secondary btn-sm"}>{r.month} · {t(valueLabel(r.status))}</Link>)}</nav>
      {run && (<>
        <div className="grid gap-3 sm:grid-cols-5">
          {([["Gross", sum("gross")], ["PAYE to URA", sum("paye")], ["NSSF (5%+10%)", sum("nssfEmployee") + sum("nssfEmployer")], ["Net pay", sum("net")], ["Cost to school", sum("gross") + sum("nssfEmployer")]] as const).map(([l, v]) => (
            <div key={l} className="card"><div className="text-xs uppercase text-stone-500">{l}</div><div className="text-lg font-semibold">{formatUGX(v, ctx.school.currency)}</div></div>
          ))}
        </div>
        <div className="card flex flex-wrap items-center gap-2">
          <span className="badge">{t(valueLabel(run.status))}</span>
          {run.financeBy && <span className="text-xs text-stone-500">{t("Finance:")}{" "}{people.get(run.financeBy)}</span>}
          {run.adminBy && <span className="text-xs text-stone-500">{t("Admin:")}{" "}{people.get(run.adminBy)}</span>}
          <span className="flex-1" />
          {run.status === "draft" && canManage && (<>
            <RowAction action={advanceRun} hidden={{ id: run.id, step: "recalculate" }} label={t("Recalculate")} />
            <RowAction action={advanceRun} hidden={{ id: run.id, step: "finance" }} label={t("Approve (finance)")} className="btn btn-sm" />
            <RowAction action={advanceRun} hidden={{ id: run.id, step: "delete" }} label={t("Delete draft")} />
          </>)}
          {run.status === "finance_approved" && canApprove && <RowAction action={advanceRun} hidden={{ id: run.id, step: "admin" }} label={t("Final approval")} className="btn btn-sm" />}
          {run.status === "approved" && canManage && <RowAction action={advanceRun} hidden={{ id: run.id, step: "paid" }} label={t("Mark as paid")} className="btn btn-sm" />}
          {(run.status === "approved" || run.status === "paid") && (<>
            <a className="btn-secondary btn-sm" href={`/api/payroll/${run.id}?type=bank`}>{t("Bank file (CSV)")}</a>
            <a className="btn-secondary btn-sm" href={`/api/payroll/${run.id}?type=mobile_money`}>{t("Mobile money file (CSV)")}</a>
          </>)}
        </div>
        {multi && allSlips.length > 0 && (
          <div className="card overflow-x-auto">
            <h2 className="mb-2 font-semibold">{t("By campus")}</h2>
            <table className="table"><thead><tr><th>{t("Campus")}</th><th className="text-right">{t("Staff")}</th><th className="text-right">{t("Gross")}</th><th className="text-right">{t("Net")}</th><th className="text-right">{t("Cost to school")}</th><th /></tr></thead>
              <tbody>{byCampus.map((c) => (
                <tr key={c.key}><td>{c.name}</td><td className="text-right">{c.staff}</td><td className="text-right">{formatUGX(c.gross, ctx.school.currency)}</td><td className="text-right">{formatUGX(c.net, ctx.school.currency)}</td><td className="text-right">{formatUGX(c.cost, ctx.school.currency)}</td>
                  <td><Link className="text-xs text-brand-700" href={`/payroll?run=${run.id}&campus=${c.key}`}>{t("Show staff")}</Link></td></tr>
              ))}</tbody></table>
            {campusFilter && <p className="mt-2 text-sm">{t("Showing one campus.")}{" "}<Link className="text-brand-700" href={`/payroll?run=${run.id}`}>{t("Show everyone")}</Link></p>}
          </div>
        )}
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>{t("Staff")}</th><th className="text-right">{t("Gross")}</th><th className="text-right">PAYE</th><th className="text-right">{t("NSSF 5%")}</th><th className="text-right">{t("Other")}</th><th className="text-right">{t("Net")}</th><th>{t("Pay to")}</th><th /></tr></thead>
            <tbody>{slips.map((x) => (
              <tr key={x.id}><td className="font-medium">{x.name}</td><td className="text-right">{formatUGX(x.gross, ctx.school.currency)}</td><td className="text-right">{formatUGX(x.paye, ctx.school.currency)}</td>
                <td className="text-right">{formatUGX(x.nssfEmployee, ctx.school.currency)}</td><td className="text-right">{formatUGX(x.otherDeductions.reduce((a, d) => a + d.amount, 0), ctx.school.currency)}</td>
                <td className="text-right font-semibold">{formatUGX(x.net, ctx.school.currency)}</td><td className="text-xs">{x.payMethod.replace("_", " ")} {x.payTo}</td>
                <td><Link className="text-xs text-brand-700" href={`/payroll/slip/${x.id}`}>{t("Payslip")}</Link></td></tr>
            ))}</tbody>
          </table>
          {!slips.length && <p className="muted">{t("No staff with a salary on record. Add basic salaries in HR first.")}</p>}
        </div>
      </>)}
    </div>
  );
}
