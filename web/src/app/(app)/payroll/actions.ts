"use server";
import { revalidatePath } from "next/cache";
import { ugandanTax } from "@/lib/currency";
import { and, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm, Forbidden } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { staffOf } from "@/lib/staff";
import { payslip, workingDays } from "@/lib/payroll";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";

const monthBounds = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return [`${m}-01`, `${m}-${String(last).padStart(2, "0")}`] as const;
};

async function compute(schoolId: string, runId: string, month: string, country: string) {
  const [from, to] = monthBounds(month);
  const staff = (await staffOf(schoolId)).filter((x) => x.profile && x.profile.basicSalary > 0 && x.profile.startDate <= to && (!x.profile.endDate || x.profile.endDate >= from));
  const unpaid = await db.select().from(s.leaveRequests).where(and(eq(s.leaveRequests.schoolId, schoolId), eq(s.leaveRequests.type, "unpaid"), eq(s.leaveRequests.status, "approved"), lte(s.leaveRequests.startsOn, to), gte(s.leaveRequests.endsOn, from)));
  const wd = workingDays(from, to);
  await db.delete(s.payslips).where(eq(s.payslips.runId, runId));
  for (const x of staff) {
    const p = x.profile!;
    const days = unpaid.filter((u) => u.membershipId === x.id).reduce((a, u) => a + workingDays(u.startsOn > from ? u.startsOn : from, u.endsOn < to ? u.endsOn : to), 0);
    const r = payslip({ basic: p.basicSalary, allowances: p.allowances, deductions: p.deductions, unpaidLeaveDays: days, workingDays: wd, statutory: ugandanTax(country) });
    await db.insert(s.payslips).values({
      runId, membershipId: x.id, name: x.name, basic: p.basicSalary, allowances: p.allowances, gross: r.gross, paye: r.paye, nssfEmployee: r.nssfEmployee, nssfEmployer: r.nssfEmployer,
      otherDeductions: p.deductions, unpaidLeaveDeduction: r.unpaid, net: r.net, payMethod: p.payMethod,
      payTo: p.payMethod === "bank" ? `${p.bankName ?? ""} ${p.accountNo ?? ""}`.trim() : p.payMethod === "mobile_money" ? p.momoPhone : null,
    });
  }
  return staff.length;
}

export async function createRun(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("payroll.manage");
    const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month").parse(fd.get("month"));
    const exists = await db.query.payrollRuns.findFirst({ where: and(eq(s.payrollRuns.schoolId, ctx.school.id), eq(s.payrollRuns.month, month)) });
    if (exists) throw new UserError(`There is already a payroll for ${month}.`);
    const [run] = await db.insert(s.payrollRuns).values({ schoolId: ctx.school.id, month, createdBy: ctx.user.id }).returning();
    const n = await compute(ctx.school.id, run.id, month, ctx.school.country);
    await audit(ctx, "payroll.create", "payroll", run.id, { month, staff: n });
    revalidatePath("/payroll");
    return `Draft payroll for ${month} created with ${n} payslips.`;
  });
}

export async function advanceRun(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { id, step } = z.object({ id: z.uuid(), step: z.enum(["recalculate", "finance", "admin", "paid", "delete"]) }).parse(Object.fromEntries(fd));
    const ctx = await requirePerm(step === "admin" ? "payroll.approve" : "payroll.manage");
    const run = await db.query.payrollRuns.findFirst({ where: and(eq(s.payrollRuns.id, id), eq(s.payrollRuns.schoolId, ctx.school.id)) });
    if (!run) throw new UserError("Payroll not found");
    const need = { recalculate: "draft", delete: "draft", finance: "draft", admin: "finance_approved", paid: "approved" } as const;
    if (run.status !== need[step]) throw new UserError(`This payroll is ${run.status.replace("_", " ")}; that step isn't available.`);
    if (step === "recalculate") { await compute(ctx.school.id, run.id, run.month, ctx.school.country); }
    else if (step === "delete") { await db.delete(s.payrollRuns).where(eq(s.payrollRuns.id, id)); }
    else if (step === "finance") { await db.update(s.payrollRuns).set({ status: "finance_approved", financeBy: ctx.user.id }).where(eq(s.payrollRuns.id, id)); }
    else if (step === "admin") {
      // Two different people must sign off (Finance HOD, then Institution Admin).
      if (run.financeBy === ctx.user.id) throw new Forbidden("The final approval must come from someone other than the finance approver.");
      await db.update(s.payrollRuns).set({ status: "approved", adminBy: ctx.user.id }).where(eq(s.payrollRuns.id, id));
    } else { await db.update(s.payrollRuns).set({ status: "paid", paidAt: new Date() }).where(eq(s.payrollRuns.id, id)); }
    await audit(ctx, `payroll.${step}`, "payroll", id, { month: run.month });
    revalidatePath("/payroll");
    return { recalculate: "Payslips recalculated.", delete: "Draft deleted.", finance: "Approved by finance. It now needs the Institution Admin.", admin: "Payroll approved. Staff can now see their payslips.", paid: "Marked as paid." }[step];
  });
}
