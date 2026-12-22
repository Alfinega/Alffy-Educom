"use server";
import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import type { FormState } from "@/components/action-form";
import { refundDecisionSchema, refundPaidSchema, refundRequestSchema } from "@/lib/validation";
import { decideRefund, markRefundPaid, requestRefund } from "@/lib/refunds";
import { formatUGX } from "@/lib/money";

export async function askRefund(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const r = await requestRefund(ctx, refundRequestSchema.parse(Object.fromEntries(fd)));
    revalidatePath("/fees/refunds");
    return `Refund of ${formatUGX(r.amount, ctx.school.currency)} asked for. Someone else with fees access must approve it before it is paid.`;
  });
}

export async function answerRefund(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const r = await decideRefund(ctx, refundDecisionSchema.parse(Object.fromEntries(fd)));
    revalidatePath("/fees/refunds");
    return r.status === "approved" ? "Approved. Pay it back, then mark it paid." : "Turned down; the person who asked has been told why.";
  });
}

export async function refundPaid(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const r = await markRefundPaid(ctx, refundPaidSchema.parse(Object.fromEntries(fd)));
    revalidatePath("/fees/refunds");
    revalidatePath("/fees");
    return r.fromEscrow ? "Marked paid. It came out of EDUCOM escrow, so the school will be paid that much less." : "Marked paid. The fees were already paid to the school, so the school paid this back from its own account.";
  });
}
