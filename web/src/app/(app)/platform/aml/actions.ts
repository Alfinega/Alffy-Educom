"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Forbidden, requireCtx } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { isSystemStaff } from "@/lib/chain-rules";
import { decideAmlAlert, runAmlChecks, saveAmlSettings } from "@/lib/aml";
import type { FormState } from "@/components/action-form";

async function staff(masterOnly = false) {
  const ctx = await requireCtx();
  if (masterOnly ? ctx.user.systemRole !== "system_master" : !isSystemStaff(ctx.user.systemRole)) throw new Forbidden(masterOnly ? "Only a System Master can change the monitoring limits." : "Only EDUCOM System Admins and Masters can do this.");
  return { ...ctx, school: null };
}

export async function runChecksNow(): Promise<FormState> {
  return attempt(async () => {
    await staff();
    const r = await runAmlChecks(new Date());
    revalidatePath("/platform/aml");
    return `Checked ${r.checked} payments and top-ups: ${r.added} new alert${r.added === 1 ? "" : "s"}.${r.unrated ? ` ${r.unrated} ${r.unrated === 1 ? "was" : "were"} in a currency with no exchange rate and left out; set the rates under School billing.` : ""}`;
  });
}

export async function closeAlert(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const v = z.object({ id: z.uuid(), outcome: z.enum(["cleared", "reported"]), note: z.string().max(300, "Keep it under 300 characters").default("") }).parse(Object.fromEntries(fd));
    await decideAmlAlert(ctx, v);
    revalidatePath("/platform/aml");
    return v.outcome === "reported" ? "Recorded as reported." : "Cleared.";
  });
}

export async function saveLimits(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff(true);
    const v = z.object({
      cashThreshold: z.coerce.number("Enter the cash limit").int("Whole shillings only").min(100_000, "At least 100,000"),
      windowDays: z.coerce.number("Enter the days").int().min(1, "At least 1 day").max(90, "At most 90 days"),
      manyLearners: z.coerce.number("Enter the number of learners").int().min(2, "At least 2").max(100, "At most 100"),
    }).parse(Object.fromEntries(fd));
    await saveAmlSettings(ctx, v);
    revalidatePath("/platform/aml");
    return "Saved. The next check uses these limits.";
  });
}
