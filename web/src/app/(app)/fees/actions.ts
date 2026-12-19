"use server";
import { revalidatePath } from "next/cache";
import { and, eq, gte } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { feeItemSchema, paymentSchema } from "@/lib/validation";
import { generateInvoices, recordPayment, clearPayment, failPayment, runSettlement } from "@/lib/fees";
import { providerFor } from "@/lib/providers";
import { assertTermEditable } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import type { FormState } from "@/components/action-form";
import { onInvoicesGenerated } from "@/lib/notify-events";
import { ownCampusId } from "@/lib/campuses";

export async function addFeeItem(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const v = feeItemSchema.parse(Object.fromEntries(fd));
    await assertTermEditable(v.termId, ctx.school.id);
    const [row] = await db.insert(s.feeItems).values({ schoolId: ctx.school.id, termId: v.termId, levelId: v.levelId || null, campusId: await ownCampusId(ctx.school.id, fd.get("campusId")), studentType: v.studentType || null, name: v.name, amount: v.amount }).returning();
    await audit(ctx, "fees.item.add", "fee_item", row.id, { amount: v.amount });
    revalidatePath("/fees");
    return `Added ${v.name}.`;
  });
}

export async function removeFeeItem(fd: FormData) {
  const ctx = await requirePerm("fees.manage");
  const id = String(fd.get("id"));
  await db.delete(s.feeItems).where(and(eq(s.feeItems.id, id), eq(s.feeItems.schoolId, ctx.school.id)));
  await audit(ctx, "fees.item.remove", "fee_item", id);
  revalidatePath("/fees");
}

export async function generateTermInvoices(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const termId = String(fd.get("termId"));
    await assertTermEditable(termId, ctx.school.id);
    const since = new Date();
    const n = await generateInvoices(ctx, termId, String(fd.get("dueOn") || new Date().toISOString().slice(0, 10)));
    if (n) await onInvoicesGenerated((await db.select({ id: s.invoices.id }).from(s.invoices).where(and(eq(s.invoices.schoolId, ctx.school.id), eq(s.invoices.termId, termId), gte(s.invoices.createdAt, since)))).map((r) => r.id));
    revalidatePath("/fees");
    return n ? `Created ${n} invoices.` : "Every enrolled student already has an invoice for this term.";
  });
}

export async function takePayment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.record");
    const v = paymentSchema.parse(Object.fromEntries(fd));
    let providerRef = v.providerRef;
    if ((v.method === "mtn_momo" || v.method === "airtel_money") && !providerRef) {
      const phone = v.payerPhone!.replace(/[\s-]/g, "").replace(/^0/, "+256").replace(/^256/, "+256");
      providerRef = (await providerFor(v.method).requestToPay({ amount: v.amount, currency: "UGX", phone, reference: v.invoiceId })).providerRef;
    }
    const p = await recordPayment(ctx, { ...v, providerRef });
    revalidatePath("/fees");
    return p.method === "cash" || p.method === "bank"
      ? `Recorded ${formatUGX(p.amount)}. Receipt issued.`
      : `Payment prompt sent for ${formatUGX(p.amount)}. It clears when the provider confirms.`;
  });
}

export async function confirmPayment(fd: FormData) {
  const ctx = await requirePerm("fees.manage");
  const id = String(fd.get("id"));
  if (fd.get("outcome") === "fail") await failPayment(ctx, id);
  else await clearPayment(ctx, id);
  revalidatePath("/fees");
}

export async function settleNow(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const st = await runSettlement(ctx);
    revalidatePath("/fees");
    return st ? `Settlement of ${formatUGX(st.amount)} created for ${st.scheduledFor}.` : "Nothing is due for settlement yet (fees settle the next working day after they clear).";
  });
}
