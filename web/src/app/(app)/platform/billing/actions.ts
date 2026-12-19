"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requireCtx } from "@/lib/auth";
import { billingTick, changePlan, recordPlatformPayment } from "@/lib/billing";
import { isSystemStaff } from "@/lib/chain-rules";
import { formatUGX } from "@/lib/money";
import type { FormState } from "@/components/action-form";

const optInt = z.string().trim().optional().transform((v, c) => {
  if (!v) return null;
  const n = Number(v.replace(/[, ]/g, ""));
  if (!Number.isInteger(n) || n < 0) { c.addIssue({ code: "custom", message: "Use a whole number, or leave it blank" }); return z.NEVER; }
  return n;
});

async function staffCtx(masterOnly = false) {
  const ctx = await requireCtx();
  if (masterOnly ? ctx.user.systemRole !== "system_master" : !isSystemStaff(ctx.user.systemRole)) {
    throw new Forbidden(masterOnly ? "Only a System Master can change plan prices and limits." : "Only EDUCOM System Admins and Masters can do this.");
  }
  return ctx;
}
const done = () => { revalidatePath("/platform/billing"); revalidatePath("/billing"); };

export async function savePlan(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx(true);
    const v = z.object({
      id: z.uuid(), name: z.string().trim().min(2).max(40),
      priceMonthlyUsd: optInt, priceMonthlyUgx: optInt, maxStudents: optInt, maxStaff: optInt, trialDays: optInt,
    }).parse(Object.fromEntries(fd));
    const before = await db.query.subscriptionPlans.findFirst({ where: eq(s.subscriptionPlans.id, v.id) });
    if (!before) throw new Forbidden("Plan not found.");
    await db.update(s.subscriptionPlans).set({
      name: v.name, priceMonthlyUsd: v.priceMonthlyUsd, priceMonthlyUgx: v.priceMonthlyUgx, maxStudents: v.maxStudents, maxStaff: v.maxStaff,
      trialDays: before.code === "trial" ? v.trialDays ?? 30 : null, isActive: fd.has("isActive"), updatedAt: new Date(),
    }).where(eq(s.subscriptionPlans.id, v.id));
    await audit({ ...ctx, school: null }, "billing.plan.update", "subscription_plan", v.id, { before, after: v });
    done();
    return `Saved the ${v.name} plan. Schools already on it keep their current invoices; new invoices use the new price.`;
  });
}

export async function setSchoolPlan(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx();
    const v = z.object({
      schoolId: z.uuid(), planCode: z.enum(["trial", "basic", "standard", "premium", "enterprise"]), cycle: z.enum(["monthly", "annual"]),
      customPriceUgx: optInt, note: z.string().trim().max(200).optional().transform((x) => x || null),
    }).parse(Object.fromEntries(fd));
    const r = await changePlan(ctx, v.schoolId, v);
    done();
    return r.invoice ? `Moved to ${r.plan.name}. Invoice ${r.invoice.number} for ${formatUGX(r.invoice.amount)} is due ${r.invoice.dueOn}.` : `Moved to ${r.plan.name}.`;
  });
}

export async function recordSchoolPayment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx();
    const v = z.object({
      invoiceId: z.uuid(), method: z.enum(["bank", "mtn_momo", "airtel_money", "cash"]),
      ref: z.string().trim().max(80).optional().transform((x) => x || null),
    }).parse(Object.fromEntries(fd));
    const inv = await recordPlatformPayment(ctx, v.invoiceId, v);
    done();
    return `Marked ${inv.number} paid.`;
  });
}

export async function runBillingNow(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx();
    const r = await billingTick({ ...ctx, school: null });
    done();
    return `Billing run: ${r.invoiced} invoices issued, ${r.changed.length} schools changed status.`;
  });
}
