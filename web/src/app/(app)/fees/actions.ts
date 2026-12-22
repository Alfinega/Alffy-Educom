"use server";
import { methodsAccepted } from "@/lib/school-prefs";
import { normalisePhone, phoneHint } from "@/lib/currency";
import { UserError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { and, eq, gte } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { feeItemSchema, paymentSchema } from "@/lib/validation";
import { generateInvoices, recordPayment, clearPayment, failPayment, runSettlement } from "@/lib/fees";
import { providerForSchool } from "@/lib/payouts";
import { assertTermEditable } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import type { FormState } from "@/components/action-form";
import { onInvoicesGenerated } from "@/lib/notify-events";
import { ownCampusId } from "@/lib/campuses";
import { formId, isoDate, optionalId, readField, readForm, tryReadForm } from "@/lib/form";
import { z } from "zod";

export async function addFeeItem(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const v = feeItemSchema.parse(Object.fromEntries(fd));
    await assertTermEditable(v.termId, ctx.school.id);
    const [row] = await db.insert(s.feeItems).values({ schoolId: ctx.school.id, termId: v.termId, levelId: v.levelId || null, campusId: await ownCampusId(ctx.school.id, readField(fd, "campusId", optionalId) ?? null), studentType: v.studentType || null, name: v.name, amount: v.amount }).returning();
    await audit(ctx, "fees.item.add", "fee_item", row.id, { amount: v.amount });
    revalidatePath("/fees");
    return `Added ${v.name}.`;
  });
}

export async function removeFeeItem(fd: FormData) {
  const ctx = await requirePerm("fees.manage");
  const f = tryReadForm(fd, { id: formId });
  if (!f) return;
  const { id } = f;
  await db.delete(s.feeItems).where(and(eq(s.feeItems.id, id), eq(s.feeItems.schoolId, ctx.school.id)));
  await audit(ctx, "fees.item.remove", "fee_item", id);
  revalidatePath("/fees");
}

export async function generateTermInvoices(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const { termId, dueOn } = readForm(fd, { termId: formId, dueOn: z.preprocess((v) => v || undefined, isoDate.optional()) });
    await assertTermEditable(termId, ctx.school.id);
    const since = new Date();
    const r = await generateInvoices(ctx, termId, dueOn ?? new Date().toISOString().slice(0, 10));
    const n = r.created + r.ahead;
    if (n) await onInvoicesGenerated((await db.select({ id: s.invoices.id }).from(s.invoices).where(and(eq(s.invoices.schoolId, ctx.school.id), gte(s.invoices.createdAt, since)))).map((r) => r.id));
    revalidatePath("/fees");
    if (!n) return "Every enrolled student already has an invoice for this term.";
    const extra = [
      r.monthly ? `${r.monthly} split into monthly parts for families who pay monthly` : "",
      r.ahead ? `${r.ahead} for later terms for families who pay for the whole year` : "",
      r.missing.length && r.annualLearners ? `the later terms ${r.missing.join(" and ")} have no fee items yet, so families who pay yearly get those invoices when you create them` : "",
    ].filter(Boolean);
    return `Created ${r.created} invoices.${extra.length ? ` ${extra.join("; ")}.` : ""}`;
  });
}

export async function takePayment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.record");
    const v = paymentSchema.parse(Object.fromEntries(fd));
    if (!(methodsAccepted(ctx.school.settings) as string[]).includes(v.method)) throw new UserError("The school doesn't take payments this way. Choose another way to pay.");
    let providerRef = v.providerRef, payerPhone = v.payerPhone;
    if ((v.method === "mtn_momo" || v.method === "airtel_money") && !providerRef) {
      const phone = normalisePhone(v.payerPhone ?? "", ctx.school.country);
      if (!phone) throw new UserError(phoneHint(ctx.school.country) + ".");
      providerRef = (await (await providerForSchool(v.method, ctx.school.country)).requestToPay({ amount: v.amount, currency: ctx.school.currency, phone, reference: v.invoiceId, country: ctx.school.country })).providerRef;
      payerPhone = phone;
    }
    const p = await recordPayment(ctx, { ...v, payerPhone, providerRef });
    revalidatePath("/fees");
    return p.method === "cash" || p.method === "bank"
      ? `Recorded ${formatUGX(p.amount, ctx.school.currency)}. Receipt issued.`
      : `Payment prompt sent for ${formatUGX(p.amount, ctx.school.currency)}. It clears when the provider confirms.`;
  });
}

export async function confirmPayment(fd: FormData) {
  const ctx = await requirePerm("fees.manage");
  const f = tryReadForm(fd, { id: formId, outcome: z.enum(["clear", "fail"]).optional() });
  if (!f) return;
  const { id } = f;
  if (f.outcome === "fail") await failPayment(ctx, id);
  else await clearPayment(ctx, id);
  revalidatePath("/fees");
}

export async function settleNow(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const st = await runSettlement(ctx);
    revalidatePath("/fees");
    return st ? `Settlement of ${formatUGX(st.amount, ctx.school.currency)} created for ${st.scheduledFor}.` : "Nothing is due for settlement yet (fees settle the next working day after they clear).";
  });
}
