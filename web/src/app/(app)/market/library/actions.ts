"use server";
import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { formatUGX } from "@/lib/money";
import { assertFeature } from "@/lib/safety";
import { feeOf } from "@/lib/community-rules";
import { ageOfStudent, balanceOf, ensureWallet, lockWallet, post, studentOf } from "@/lib/wallet";
import type { FormState } from "@/components/action-form";
import { flag, readField } from "@/lib/form";
import { LIB_DAYS, nextPeriod, planRefusal, priceFor, SCOPE_LABEL, scopeRefusal, type Scope } from "@/lib/library-rules";
import { planOf, seatsFor, subsFor, viewerOf } from "@/lib/library";

async function libCtx() {
  const ctx = await requirePerm("market.use");
  await assertFeature(ctx.school.id, "marketplace");
  await assertFeature(ctx.school.id, "wallets");
  return ctx;
}
const done = (id?: string) => { revalidatePath("/market"); revalidatePath("/wallet"); if (id) revalidatePath(`/market/library/${id}`); };

/** The seller sets, changes or stops their library plan. Stopping keeps months already paid running. */
export async function saveCreatorPlan(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await libCtx();
    const off = readField(fd, "off", flag);
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const age = ageOfStudent(st);
    if (age != null && age < 18) throw new UserError("Students under 18 can't run a paid library.");
    if (off) {
      await db.update(s.creatorPlans).set({ active: false, updatedAt: new Date() }).where(and(eq(s.creatorPlans.sellerId, ctx.user.id), eq(s.creatorPlans.schoolId, ctx.school.id)));
      await audit(ctx, "market.library_plan", "user", ctx.user.id, { active: false });
      done(ctx.user.id);
      return "Your library is closed to new subscribers. Months already paid carry on.";
    }
    const v = z.object({ monthlyPrice: z.coerce.number().int("Whole shillings only"), seatPrice: z.string().trim().optional() }).parse(Object.fromEntries(fd));
    const seat = v.seatPrice ? Number(v.seatPrice) : null;
    if (seat != null && !Number.isFinite(seat)) throw new UserError("The price per person must be a number.");
    const why = planRefusal(v.monthlyPrice, seat);
    if (why) throw new UserError(why);
    await db.insert(s.creatorPlans).values({ sellerId: ctx.user.id, schoolId: ctx.school.id, monthlyPrice: v.monthlyPrice, seatPrice: seat, active: true })
      .onConflictDoUpdate({ target: [s.creatorPlans.sellerId, s.creatorPlans.schoolId], set: { monthlyPrice: v.monthlyPrice, seatPrice: seat, active: true, updatedAt: new Date() } });
    await audit(ctx, "market.library_plan", "user", ctx.user.id, { monthlyPrice: v.monthlyPrice, seatPrice: seat });
    done(ctx.user.id);
    return `Your library is open: ${formatUGX(v.monthlyPrice, ctx.school.currency)} a month${seat ? `, or ${formatUGX(seat, ctx.school.currency)} a person for a department or the whole school` : ""}.`;
  });
}

/** One month of a seller's library, paid now from the payer's wallet, for the payer, their department or the whole school. */
export async function subscribeLibrary(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await libCtx();
    const creatorId = z.uuid().parse(fd.get("creatorId"));
    const scope = z.enum(["person", "department", "school"]).parse(fd.get("scope")) as Scope;
    const plan = await planOf(ctx.school.id, creatorId);
    if (!plan || !plan.active) throw new UserError("This seller's library isn't open.");
    const v = await viewerOf(ctx);
    const age = ageOfStudent(await studentOf(ctx.user.id, ctx.school.id));
    const why = scopeRefusal({ scope, age, isHod: !!v.hodDepartment, department: v.hodDepartment, isAdmin: v.isAdmin, seatPrice: plan.seatPrice, self: creatorId === ctx.user.id });
    if (why) throw new UserError(why);
    const department = scope === "department" ? v.hodDepartment : null;
    const seats = await seatsFor(ctx.school.id, scope, department);
    const amount = priceFor(scope, plan, seats);
    if (amount == null) throw new UserError("Nobody would be covered.");
    // The price the payer saw must still be the price: the form carries it.
    const seen = Number(fd.get("expect"));
    if (Number.isFinite(seen) && seen > 0 && seen !== amount) throw new UserError(`The price is now ${formatUGX(amount, ctx.school.currency)} (${seats} ${seats === 1 ? "person" : "people"}). Check it and press again.`);
    const fee = feeOf(amount);
    const wallet = await ensureWallet(ctx.user.id, ctx.school.id);
    const seller = await ensureWallet(creatorId, ctx.school.id);
    const sub = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"lib:" + ctx.school.id + ":" + creatorId}))`);
      const w = await lockWallet(tx, wallet.id);
      if (w.frozen) throw new UserError("Your wallet is frozen.");
      if ((await balanceOf(w.id, tx)) < amount) throw new UserError("Not enough money in your wallet.");
      const current = (await subsFor(ctx.school.id, creatorId)).find((x) => x.scope === scope && (scope === "person" ? x.payerId === ctx.user.id : scope === "department" ? x.department === department : true));
      const period = nextPeriod(current?.endsAt ?? null);
      const [row] = await tx.insert(s.librarySubs).values({ schoolId: ctx.school.id, creatorId, payerId: ctx.user.id, scope, department, seats, amount, fee, ...period }).returning();
      await post(tx, [
        { account: "wallet", walletId: w.id, amount: -amount, category: "purchase" },
        { account: "wallet", walletId: seller.id, amount: amount - fee, category: "purchase" },
        { account: "platform_fees", amount: fee, category: "fee" },
      ], { memo: `Library month (${SCOPE_LABEL[scope].toLowerCase()})`, by: ctx.user.id, role: "subscriber" });
      return row;
    });
    await audit(ctx, "market.library_subscribe", "user", creatorId, { scope, seats, amount, endsAt: sub.endsAt.toISOString() });
    done(creatorId);
    return `Paid ${formatUGX(amount, ctx.school.currency)} for ${LIB_DAYS} days${scope === "person" ? "" : ` for ${seats} ${seats === 1 ? "person" : "people"}`}, until ${sub.endsAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Kampala" })}. It doesn't renew by itself.`;
  });
}
