"use server";
import { methodsAccepted } from "@/lib/school-prefs";
import { normalisePhone, phoneHint } from "@/lib/currency";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm, type Ctx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { formatUGX } from "@/lib/money";
import { providerForSchool } from "@/lib/payouts";
import { myStudents } from "@/lib/queries";
import { assertFeature } from "@/lib/safety";
import { capture, deliverDigital, lockPurchase, move, returnStock } from "@/lib/market";
import { spendCheck } from "@/lib/community-rules";
import { balanceOf, clearTopup, ensureWallet, lockWallet, spentToday } from "@/lib/wallet";
import type { FormState } from "@/components/action-form";
import { flag, readField } from "@/lib/form";

const done = () => { revalidatePath("/wallet"); revalidatePath("/market"); };

/** The wallet a user may operate: their own, or a linked child's (parents). */
async function operable(ctx: Ctx, walletId: string | null) {
  const own = await ensureWallet(ctx.user.id, ctx.school.id);
  if (!walletId || walletId === own.id) return { w: own, asParent: false };
  const w = await db.query.wallets.findFirst({ where: eq(s.wallets.id, walletId) });
  const kids = await myStudents(ctx.school.id, ctx.user.id);
  if (!w || !kids.some((k) => k.userId === w.userId && k.userId !== ctx.user.id)) throw new Forbidden("You can only manage your own wallet or your child's.");
  return { w, asParent: true };
}

export async function requestTopup(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("wallet.use");
    await assertFeature(ctx.school.id, "wallets");
    const v = z.object({
      walletId: z.string().optional(), amount: z.coerce.number().int("Whole amounts only").min(500, "At least 500").max(2_000_000, "At most 2,000,000 at a time"),
      method: z.enum(["mtn_momo", "airtel_money", "cash"]), phone: z.string().optional(),
    }).parse(Object.fromEntries(fd));
    if (!(methodsAccepted(ctx.school.settings) as string[]).includes(v.method)) throw new UserError("The school doesn't take top-ups this way. Choose another way.");
    const { w } = await operable(ctx, v.walletId || null);
    if (w.frozen) throw new UserError("This wallet is frozen.");
    let providerRef: string | null = null, phone: string | null = null;
    if (v.method !== "cash") {
      phone = normalisePhone(v.phone ?? "", ctx.school.country);
      if (!phone) throw new UserError(phoneHint(ctx.school.country) + ".");
      ({ providerRef } = await (await providerForSchool(v.method, ctx.school.country)).requestToPay({ amount: v.amount, currency: ctx.school.currency, phone, reference: w.id, country: ctx.school.country }));
    }
    const [t] = await db.insert(s.walletTopups).values({ walletId: w.id, schoolId: ctx.school.id, amount: v.amount, method: v.method, phone, providerRef, requestedBy: ctx.user.id }).returning();
    await audit(ctx, "wallet.topup_request", "wallet_topup", t.id, { amount: v.amount, method: v.method });
    done();
    return v.method === "cash"
      ? `Pay ${formatUGX(v.amount, ctx.school.currency)} at the bursar's office and quote ${t.id.slice(0, 8).toUpperCase()}. The money shows once they confirm it.`
      : `Approve the ${formatUGX(v.amount, ctx.school.currency)} prompt on ${phone}. The money shows once the network confirms it.`;
  });
}

/** Bursar confirms money received (cash, or a mobile money payment seen on the statement). */
export async function confirmTopup(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("wallet.manage");
    const t = await db.query.walletTopups.findFirst({ where: and(eq(s.walletTopups.id, z.uuid().parse(fd.get("topupId"))), eq(s.walletTopups.schoolId, ctx.school.id)) });
    if (!t) throw new UserError("Top-up not found");
    const w = await db.query.wallets.findFirst({ where: eq(s.wallets.id, t.walletId) });
    if (w?.userId === ctx.user.id) throw new Forbidden("Someone else must confirm a top-up to your own wallet.");
    const fail = readField(fd, "fail", flag);
    if (fail) {
      await db.update(s.walletTopups).set({ status: "failed", clearedBy: ctx.user.id, clearedAt: new Date() }).where(and(eq(s.walletTopups.id, t.id), eq(s.walletTopups.status, "pending")));
    } else if (!(await clearTopup(t.id, { id: ctx.user.id, role: "bursar" }))) throw new UserError("Already handled.");
    await audit(ctx, fail ? "wallet.topup_failed" : "wallet.topup_confirmed", "wallet_topup", t.id, { amount: t.amount });
    done();
    return fail ? "Marked as not received." : `${formatUGX(t.amount, ctx.school.currency)} added to the wallet.`;
  });
}

export async function setControls(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("wallet.use");
    const { w, asParent } = await operable(ctx, z.uuid().parse(fd.get("walletId")));
    if (!asParent) throw new Forbidden("Only a parent can change a child's wallet controls.");
    const money = z.union([z.literal(""), z.coerce.number().int().min(0).max(10_000_000)]).transform((x) => (x === "" ? null : x));
    const v = z.object({ dailyLimit: money, approveAbove: money }).parse({ dailyLimit: fd.get("dailyLimit") ?? "", approveAbove: fd.get("approveAbove") ?? "" });
    const frozen = readField(fd, "frozen", flag);
    await db.update(s.wallets).set({ dailyLimit: v.dailyLimit, approveAbove: v.approveAbove, sellingAllowed: readField(fd, "sellingAllowed", flag), frozen, frozenReason: frozen ? "Frozen by a parent" : null }).where(eq(s.wallets.id, w.id));
    await audit(ctx, "wallet.controls", "wallet", w.id, { ...v, sellingAllowed: readField(fd, "sellingAllowed", flag), frozen });
    done();
    return "Controls saved.";
  });
}

export async function freezeWallet(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("wallet.manage");
    const w = await db.query.wallets.findFirst({ where: and(eq(s.wallets.id, z.uuid().parse(fd.get("walletId"))), eq(s.wallets.schoolId, ctx.school.id)) });
    if (!w) throw new UserError("Wallet not found");
    const freeze = readField(fd, "freeze", flag);
    const reason = freeze ? z.string().trim().min(3, "Give a reason").parse(fd.get("reason")) : null;
    await db.update(s.wallets).set({ frozen: freeze, frozenReason: reason }).where(eq(s.wallets.id, w.id));
    await audit(ctx, freeze ? "wallet.freeze" : "wallet.unfreeze", "wallet", w.id, { reason });
    done();
    return freeze ? "Wallet frozen." : "Wallet unfrozen.";
  });
}

/** A parent approves or declines a child's purchase that was over the approval amount. */
export async function decidePurchase(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("wallet.use");
    await assertFeature(ctx.school.id, "marketplace");
    const id = z.uuid().parse(fd.get("purchaseId"));
    const approve = readField(fd, "approve", flag);
    const pre = await db.query.purchases.findFirst({ where: eq(s.purchases.id, id) });
    if (!pre || (pre.schoolId !== ctx.school.id && pre.buyerSchoolId !== ctx.school.id)) throw new UserError("Purchase not found");
    const buyerWallet = await ensureWallet(pre.buyerId, ctx.school.id);
    const { asParent } = await operable(ctx, buyerWallet.id);
    if (!asParent) throw new Forbidden("Only the child's parent can approve this.");
    const by = { id: ctx.user.id, role: "parent" };
    let digital = false;
    await db.transaction(async (tx) => {
      const p = await lockPurchase(tx, id);
      if (p.state !== "PENDING") throw new UserError("This purchase has already been handled.");
      if (!approve) { await move(tx, p, "VOIDED", by, "Declined by a parent"); await returnStock(tx, p.listingId); return; }
      const w = await lockWallet(tx, buyerWallet.id);
      const check = spendCheck({ balance: await balanceOf(w.id, tx), frozen: w.frozen, dailyLimit: w.dailyLimit, approveAbove: null, spentToday: await spentToday(w.id, tx) }, p.amount);
      if (check !== "ok") throw new UserError(check);
      digital = await deliverDigital(tx, await capture(tx, p, w.id, by), ctx.user.id);
    });
    await audit(ctx, approve ? "market.parent_approve" : "market.parent_decline", "purchase", id);
    done();
    return !approve ? "Declined. Nothing was paid." : digital ? "Approved. Your child can open the digital item now." : "Approved. The money is held safely until your child receives the item.";
  });
}
