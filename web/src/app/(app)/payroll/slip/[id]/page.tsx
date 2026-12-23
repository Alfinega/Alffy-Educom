import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { PrintButton } from "@/components/print-button";
import { idParam } from "@/lib/ids";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Payslip") };
}

function Line({ l, v, strong, cur }: { l: string; v: number; strong?: boolean; cur: string }) {
  return <div className={`flex justify-between py-1 ${strong ? "border-t border-stone-300 font-semibold" : ""}`}><span>{l}</span><span>{formatUGX(v, cur)}</span></div>;
}

export default async function Slip({ params }: PageProps<"/payroll/slip/[id]">) {
  const { t } = await getT();
  const ctx = await requireCtx();
  const id = idParam((await params).id);
  const row = await db.select({ p: s.payslips, run: s.payrollRuns, m: s.memberships, prof: s.staffProfiles }).from(s.payslips)
    .innerJoin(s.payrollRuns, eq(s.payrollRuns.id, s.payslips.runId)).innerJoin(s.memberships, eq(s.memberships.id, s.payslips.membershipId))
    .leftJoin(s.staffProfiles, eq(s.staffProfiles.membershipId, s.payslips.membershipId)).where(eq(s.payslips.id, id)).then((r) => r[0]);
  if (!row || row.run.schoolId !== ctx.school.id) notFound();
  const own = row.m.userId === ctx.user.id;
  // Payroll staff see every slip; anyone else only their own, and only once approved.
  if (!(ctx.perms.has("payroll.manage") || ctx.perms.has("payroll.approve")) && !(own && ["approved", "paid"].includes(row.run.status))) redirect("/denied");
  const { p } = row;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex justify-end print:hidden"><PrintButton /></div>
      <div className="card space-y-4">
        <div className="flex justify-between"><div><div className="text-lg font-semibold">{ctx.school.name}</div><div className="muted">{t("Payslip ·")}{" "}{row.run.month}</div></div>
          <span className="badge h-fit">{row.run.status.replace("_", " ")}</span></div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div><div className="label">{t("Name")}</div>{p.name}</div><div><div className="label">{t("Staff no.")}</div>{row.prof?.staffNo ?? "—"}</div>
          <div><div className="label">{t("Job title")}</div>{row.prof?.jobTitle ?? "—"}</div><div><div className="label">{t("NSSF / TIN")}</div>{row.prof?.nssfNo ?? "—"} / {row.prof?.tin ?? "—"}</div>
        </div>
        <div className="text-sm">
          <Line cur={ctx.school.currency} l="Basic salary" v={p.basic} />
          {p.allowances.map((a) => <Line cur={ctx.school.currency} key={a.name} l={a.name} v={a.amount} />)}
          {p.unpaidLeaveDeduction > 0 && <Line cur={ctx.school.currency} l="Unpaid leave" v={-p.unpaidLeaveDeduction} />}
          <Line cur={ctx.school.currency} l="Gross pay" v={p.gross} strong />
          <Line cur={ctx.school.currency} l="PAYE" v={-p.paye} />
          <Line cur={ctx.school.currency} l="NSSF (5%)" v={-p.nssfEmployee} />
          {p.otherDeductions.map((d) => <Line cur={ctx.school.currency} key={d.name} l={d.name} v={-d.amount} />)}
          <Line cur={ctx.school.currency} l="Net pay" v={p.net} strong />
          <div className="mt-2 text-xs text-stone-500">{t("School's NSSF contribution (10%):")}{" "}{formatUGX(p.nssfEmployer, ctx.school.currency)}{" "}{t("· Paid by")}{" "}{p.payMethod.replace("_", " ")} {p.payTo ?? ""}</div>
        </div>
      </div>
    </div>
  );
}
