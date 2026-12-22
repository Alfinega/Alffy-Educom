"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { db, schema as s } from "@/db";
import { and, eq } from "drizzle-orm";
import { formatUGX } from "@/lib/money";
import { UserError } from "@/lib/errors";
import { markPlatformFailed, orderApiPlan, orderSmsCredits, payInvoiceInApp } from "@/lib/platform-pay";
import { API_PLAN_DAYS, API_PLAN_LABEL } from "@/lib/platform-pay-rules";
import type { FormState } from "@/components/action-form";

const ugPhone = z.string().trim().regex(/^(\+?256|0)7\d{8}$/, "Enter a Ugandan mobile number, like 0772 123456").transform((v) => v.replace(/\s/g, ""));
const done = () => { revalidatePath("/billing"); revalidatePath("/announcements"); };

/** Buy SMS credits from EDUCOM (C-EDU-047). */
export async function buySmsCredits(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const raw = Object.fromEntries(fd);
    const v = z.object({
      credits: z.coerce.number("Enter how many credits").int("Whole credits only"),
      method: z.enum(["mtn_momo", "airtel_money", "bank"], "Choose how to pay"),
      phone: z.string().optional(),
    }).parse({ ...raw, credits: String(raw.credits ?? "").replace(/[,\s]/g, "") });
    const phone = v.method === "bank" ? null : ugPhone.parse(v.phone ?? "");
    const p = await orderSmsCredits(ctx, { credits: v.credits, method: v.method, phone });
    done();
    return v.method === "bank"
      ? `Order ${p.reference} for ${p.credits!.toLocaleString("en-GB")} credits: pay ${formatUGX(p.amount)} to EDUCOM's bank account with ${p.reference} as the reference. The credits are added when EDUCOM confirms the money arrived.`
      : `A payment prompt for ${formatUGX(p.amount)} was sent to ${phone}. The credits are added when the network confirms it.`;
  });
}

/** Pay one of EDUCOM's invoices by mobile money in the app. */
export async function payInvoice(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = z.object({ invoiceId: z.uuid(), method: z.enum(["mtn_momo", "airtel_money"], "Choose the network"), phone: ugPhone }).parse(Object.fromEntries(fd));
    const r = await payInvoiceInApp(ctx, v);
    done();
    return `A payment prompt for ${formatUGX(r.invoice.amount)} was sent to ${v.phone}. The invoice shows paid when the network confirms it.`;
  });
}

/** Cancel an SMS order paid by bank that hasn't been confirmed (a mobile money prompt can't be called back, so those can't be cancelled here). */
export async function cancelSmsOrder(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const id = z.uuid().parse(fd.get("id"));
    const p = await db.query.platformPayments.findFirst({ where: and(eq(s.platformPayments.id, id), eq(s.platformPayments.schoolId, ctx.school.id)) });
    if (!p || (p.kind !== "sms_credits" && p.kind !== "api_plan") || p.status !== "pending") throw new UserError("That order isn't waiting any more.");
    if (p.providerRef) throw new UserError("A mobile money prompt can't be cancelled; it ends when the network answers.");
    await markPlatformFailed(ctx, p.id, "cancelled", "Cancelled by the school.");
    done();
    return "Order cancelled.";
  });
}

/** Buy a month of a paid API plan from EDUCOM (C-EDU-079). */
export async function buyApiPlan(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = z.object({ plan: z.enum(["developer", "business"], "Choose a plan"), method: z.enum(["mtn_momo", "airtel_money", "bank"], "Choose how to pay"), phone: z.string().optional() }).parse(Object.fromEntries(fd));
    const phone = v.method === "bank" ? null : ugPhone.parse(v.phone ?? "");
    const p = await orderApiPlan(ctx, { plan: v.plan, method: v.method, phone });
    done();
    const what = `${API_PLAN_LABEL[v.plan]} API plan for ${API_PLAN_DAYS} days`;
    return v.method === "bank"
      ? `Order ${p.reference} for the ${what}: pay ${formatUGX(p.amount)} to EDUCOM's bank account with ${p.reference} as the reference. The plan starts when EDUCOM confirms the money arrived.`
      : `A payment prompt for ${formatUGX(p.amount)} was sent to ${phone}. The ${what} starts when the network confirms it.`;
  });
}
