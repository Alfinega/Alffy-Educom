"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requireCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { payoutApprovalProblem } from "@/lib/chain-rules";
import { formatUGX } from "@/lib/money";
import type { FormState } from "@/components/action-form";

/**
 * Release a scheduled fee settlement from EDUCOM escrow to the school (spec 5.2, decision on escrow).
 * The school's finance office schedules it from /fees; only EDUCOM (System Admin or Master) releases it.
 * SANDBOX: no money moves yet; the bank or mobile-money payout adapter is still to be connected.
 */
export async function releasePayout(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const problem = payoutApprovalProblem({ id: ctx.user.id, systemRole: ctx.user.systemRole });
    if (problem) throw new Forbidden(problem);
    const id = z.uuid().parse(fd.get("id"));
    const [st] = await db.update(s.settlements).set({ status: "paid", paidAt: new Date(), approvedBy: ctx.user.id })
      .where(and(eq(s.settlements.id, id), eq(s.settlements.status, "scheduled"))).returning();
    if (!st) throw new UserError("That payout has already been released.");
    await audit({ ...ctx, school: { id: st.schoolId } }, "fees.payout.released", "settlement", st.id, { amount: st.amount, sandbox: true });
    revalidatePath("/platform");
    revalidatePath("/fees");
    return `Released ${formatUGX(st.amount)} to the school (sandbox: no money moved).`;
  });
}
