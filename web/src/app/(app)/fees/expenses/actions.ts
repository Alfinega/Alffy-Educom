"use server";
import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/money";
import { ugandanTax } from "@/lib/currency";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { expenseFormSchema, voidExpenseSchema } from "@/lib/validation";
import { todayUG } from "@/lib/queries";
import { whtSettings, withholding } from "@/lib/tax-rules";

/** The bursar records money the school spent (C-EDU-041). */
export async function addExpense(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const v = expenseFormSchema.parse(Object.fromEntries(fd));
    if (v.spentOn > todayUG()) throw new UserError("The date can't be in the future.");
    if (v.campusId && !(await db.query.campuses.findFirst({ where: and(eq(s.campuses.id, v.campusId), eq(s.campuses.schoolId, ctx.school.id)) }))) throw new UserError("Choose one of the school's campuses.");
    const st = ctx.school.settings.tax;
    const w = withholding(v.amount, whtSettings({ rate: st?.whtRate, threshold: st?.whtThreshold, tin: st?.tin }), v.whtExempt);
    const [e] = await db.insert(s.expenses).values({ schoolId: ctx.school.id, ...v, whtRate: String(w.rate), whtAmount: w.withheld, recordedBy: ctx.user.id }).returning();
    await audit(ctx, "fees.expense.add", "expense", e.id, { amount: e.amount, category: e.category, spentOn: e.spentOn, withheld: w.withheld, whtExempt: v.whtExempt });
    revalidatePath("/fees/expenses");
    revalidatePath("/fees/tax");
    return w.withheld ? `Expense recorded. Pay the supplier ${formatMoney(w.net, ctx.school.currency)} and keep ${formatMoney(w.withheld, ctx.school.currency)} back for ${ugandanTax(ctx.school.country) ? "URA" : "the tax authority"}.` : "Expense recorded.";
  });
}

/** A wrong expense is voided with a reason, never deleted, so the books keep their history. */
export async function voidExpense(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("fees.manage");
    const v = voidExpenseSchema.parse(Object.fromEntries(fd));
    const [e] = await db.update(s.expenses).set({ voidedAt: new Date(), voidedBy: ctx.user.id, voidReason: v.reason })
      .where(and(eq(s.expenses.id, v.id), eq(s.expenses.schoolId, ctx.school.id), isNull(s.expenses.voidedAt))).returning();
    if (!e) throw new UserError("That expense wasn't found or is already voided.");
    await audit(ctx, "fees.expense.void", "expense", e.id, { amount: e.amount, reason: v.reason });
    revalidatePath("/fees/expenses");
    revalidatePath("/fees/tax");
    return "Voided.";
  });
}
