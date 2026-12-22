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
import { FEATURES } from "@/lib/rbac";
import { vatSettings } from "@/lib/billing-rules";
import { vatOf } from "@/lib/billing";
import { apiPlansOf, grantSmsCredits, markPlatformFailed, markPlatformPaid, payToOf, smsPriceOf } from "@/lib/platform-pay";
import { apiPlans, smsPrice } from "@/lib/platform-pay-rules";
import { UserError } from "@/lib/errors";
import { COUNTRIES } from "@/lib/currency";
import { saveFx } from "@/lib/school-currency";
import { todayUG } from "@/lib/queries";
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
    // Modules this plan includes (C-EDU-032). Ticking every module, or none, stores an empty list = everything.
    const keys = Object.keys(FEATURES);
    const picked = keys.filter((k) => fd.has(`module.${k}`));
    const features = picked.length === keys.length || picked.length === 0 ? [] : picked;
    const before = await db.query.subscriptionPlans.findFirst({ where: eq(s.subscriptionPlans.id, v.id) });
    if (!before) throw new Forbidden("Plan not found.");
    await db.update(s.subscriptionPlans).set({
      name: v.name, priceMonthlyUsd: v.priceMonthlyUsd, priceMonthlyUgx: v.priceMonthlyUgx, maxStudents: v.maxStudents, maxStaff: v.maxStaff,
      trialDays: before.code === "trial" ? v.trialDays ?? 30 : null, isActive: fd.has("isActive"), features, updatedAt: new Date(),
    }).where(eq(s.subscriptionPlans.id, v.id));
    await audit({ ...ctx, school: null }, "billing.plan.update", "subscription_plan", v.id, { before, after: { ...v, features } });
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

/** EDUCOM's VAT on invoices to schools (C-EDU-032). System Masters only; applies to invoices issued from now on. */
export async function saveVat(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx(true);
    const v = z.object({
      rate: z.coerce.number({ error: "Enter the VAT rate in percent" }).min(0, "At least 0").max(50, "At most 50"),
      tin: z.string().trim().max(30, "Keep the TIN under 30 characters").optional().transform((x) => x || null),
    }).parse(Object.fromEntries(fd));
    const before = await vatOf();
    const after = vatSettings({ rate: v.rate, pricesIncludeVat: fd.has("pricesIncludeVat"), tin: v.tin });
    await db.insert(s.platformSettings).values({ key: "billing", value: after, updatedBy: ctx.user.id })
      .onConflictDoUpdate({ target: s.platformSettings.key, set: { value: after, updatedBy: ctx.user.id, updatedAt: new Date() } });
    await audit({ ...ctx, school: null }, "billing.vat.update", "platform_settings", "billing", { before, after });
    done();
    return after.rate ? `VAT set to ${after.rate}%${after.pricesIncludeVat ? ", included in plan prices" : ", added on top of plan prices"}. New invoices use it.` : "VAT switched off. New invoices carry no VAT.";
  });
}

/* Paying EDUCOM (C-EDU-047). */

/** EDUCOM staff confirm that money for a waiting payment arrived (bank, or mobile money while no account is connected), or turn it down. */
export async function decidePlatformPayment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx();
    const v = z.object({ id: z.uuid(), outcome: z.enum(["paid", "failed"]), note: z.string().trim().max(200, "Keep the note under 200 characters").optional().transform((x) => x || null) }).parse(Object.fromEntries(fd));
    if (v.outcome === "failed" && !v.note) throw new UserError("Say why the payment is turned down; the school sees it.");
    const p = v.outcome === "paid" ? await markPlatformPaid({ ...ctx, school: null }, v.id, v.note) : await markPlatformFailed({ ...ctx, school: null }, v.id, "failed", v.note);
    done();
    return v.outcome === "paid" ? (p.kind === "sms_credits" ? `${p.reference} confirmed: ${(p.credits ?? 0).toLocaleString("en-GB")} credits added.` : p.kind === "api_plan" ? `${p.reference} confirmed: the school's API plan is extended.` : `${p.reference} confirmed and the invoice marked paid.`) : `${p.reference} turned down.`;
  });
}

/** The SMS credit price and how schools pay EDUCOM by bank. System Masters only. */
export async function saveSmsSettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx(true);
    const v = z.object({
      pricePerCredit: z.coerce.number("Enter the price per credit").int("Whole shillings only").min(0, "At least 0").max(1000, "At most 1,000"),
      minCredits: z.coerce.number("Enter the smallest order").int("Whole credits only").min(1, "At least 1").max(100_000, "At most 100,000"),
      payTo: z.string().trim().max(500, "Keep the bank details under 500 characters").default(""),
    }).parse(Object.fromEntries(fd));
    const before = { sms: await smsPriceOf(), payTo: await payToOf() };
    const sms = smsPrice(v);
    for (const [key, value] of [["sms", sms], ["pay_to", { text: v.payTo }]] as const) {
      await db.insert(s.platformSettings).values({ key, value, updatedBy: ctx.user.id })
        .onConflictDoUpdate({ target: s.platformSettings.key, set: { value, updatedBy: ctx.user.id, updatedAt: new Date() } });
    }
    await audit({ ...ctx, school: null }, "billing.sms_settings.update", "platform_settings", "sms", { before, after: { sms, payTo: v.payTo } });
    done();
    return sms.pricePerCredit ? `Saved. Schools can buy SMS credits at ${formatUGX(sms.pricePerCredit)} each.` : "Saved. SMS credits can't be bought until a price is set.";
  });
}

/** Give a school SMS credits without payment, with a reason. */
export async function giveSmsCredits(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx();
    const v = z.object({ schoolId: z.uuid("Choose a school"), credits: z.coerce.number("Enter the credits").int("Whole credits only").min(1, "At least 1").max(100_000, "At most 100,000"),
      reason: z.string().trim().min(5, "Say why the credits are given").max(200) }).parse(Object.fromEntries(fd));
    const school = await db.query.schools.findFirst({ where: eq(s.schools.id, v.schoolId), columns: { name: true } });
    if (!school) throw new UserError("Choose a school.");
    await grantSmsCredits({ ...ctx, school: null }, v.schoolId, v.credits, v.reason);
    done();
    return `${v.credits.toLocaleString("en-GB")} credits given to ${school.name}.`;
  });
}

/** API plan limits and prices (C-EDU-079). System Masters only. A price of 0 keeps a paid plan off sale. */
export async function saveApiPlans(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx(true);
    const n = (k: string, min: number, max: number, label: string) => z.coerce.number(`Enter ${label}`).int("Whole numbers only").min(min, `At least ${min.toLocaleString("en-GB")}`).max(max, `At most ${max.toLocaleString("en-GB")}`).parse(fd.get(k));
    const value = apiPlans({
      free: { daily: n("freeDaily", 100, 10_000_000, "the free plan's daily calls") },
      developer: { daily: n("developerDaily", 100, 10_000_000, "the Developer plan's daily calls"), price: n("developerPrice", 0, 10_000_000, "the Developer price") },
      business: { daily: n("businessDaily", 100, 10_000_000, "the Business plan's daily calls"), price: n("businessPrice", 0, 10_000_000, "the Business price") },
    });
    const before = await apiPlansOf();
    await db.insert(s.platformSettings).values({ key: "api_plans", value, updatedBy: ctx.user.id })
      .onConflictDoUpdate({ target: s.platformSettings.key, set: { value, updatedBy: ctx.user.id, updatedAt: new Date() } });
    await audit({ ...ctx, school: null }, "billing.api_plans.update", "platform_settings", "api_plans", { before, after: value });
    done();
    return "API plans saved.";
  });
}

/** Reference exchange rates (C-EDU-080): UGX for one unit of each other currency. Used to check money-laundering
 *  thresholds and EDUCOM-wide figures across schools; school money itself is never converted. */
export async function saveFxRates(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staffCtx(true);
    const rates: Record<string, number> = {};
    for (const c of COUNTRIES) {
      if (c.currency === "UGX") continue;
      const raw = String(fd.get(`fx_${c.currency}`) ?? "").trim();
      if (!raw) continue;
      rates[c.currency] = z.coerce.number(`Enter a number for ${c.currency}`).positive(`${c.currency} must be more than 0`).max(1_000_000, `${c.currency} looks too large`).parse(raw);
    }
    await saveFx(ctx, rates, todayUG());
    done();
    return Object.keys(rates).length ? `Saved ${Object.keys(rates).length} exchange rates.` : "Saved. No exchange rates are set.";
  });
}
