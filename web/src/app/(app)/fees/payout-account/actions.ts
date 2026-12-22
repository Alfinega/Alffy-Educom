"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { cancelPayoutAccount, requestPayoutAccount } from "@/lib/payouts";
import type { FormState } from "@/components/action-form";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

/** Ask EDUCOM to pay the school's fees out to an account (C-EDU-048). */
export async function askPayoutAccount(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = z.object({
      method: z.enum(["bank", "mtn_momo", "airtel_money"], "Choose bank or mobile money"),
      bankName: opt(80), branch: opt(80),
      accountName: z.string().trim().min(3, "Give the name on the account").max(120),
      accountNumber: z.string().trim().transform((x) => x.replace(/[\s-]/g, "")),
      registrationNo: z.string().trim().min(3, "Give the school's registration or licence number").max(60),
      tin: z.string().trim().regex(/^(\d{10})?$/, "A TIN is 10 digits").optional().transform((x) => x || null),
    }).parse(Object.fromEntries(fd));
    if (v.method === "bank") {
      if (!v.bankName) throw new UserError("Give the bank's name.");
      if (!/^\d{6,20}$/.test(v.accountNumber)) throw new UserError("A bank account number is 6 to 20 digits.");
    } else if (!/^(\+?256|0)7\d{8}$/.test(v.accountNumber)) throw new UserError("Enter a Ugandan mobile number, like 0772 123456.");
    await requestPayoutAccount(ctx, { ...v, bankName: v.method === "bank" ? v.bankName : null, branch: v.method === "bank" ? v.branch : null });
    revalidatePath("/fees/payout-account");
    return "Sent to EDUCOM. Payouts use this account once EDUCOM has checked it with the school. The other school admins have been told.";
  });
}

export async function cancelAskedAccount(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    await cancelPayoutAccount(ctx, z.uuid().parse(fd.get("id")));
    revalidatePath("/fees/payout-account");
    return "Cancelled.";
  });
}
