"use server";
import { revalidatePath } from "next/cache";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm, type Ctx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { formatUGX } from "@/lib/money";
import { moderate } from "@/lib/moderation";
import { assertFeature } from "@/lib/safety";
import { feeOf, sellerRule, spendCheck } from "@/lib/community-rules";
import { capture, deliverDigital, finishDecision, lockPurchase, move, refund, returnStock, settle } from "@/lib/market";
import { APPEAL_DECIDE_DAYS, APPEAL_HOURS, appealDecisionRefusal, appealRefusal } from "@/lib/market-appeal";
import { ageOfStudent, balanceOf, ensureWallet, lockWallet, spentToday, studentOf } from "@/lib/wallet";
import type { FormState } from "@/components/action-form";
import { flag, readField, text } from "@/lib/form";
import { AGE_RATINGS, ratingAllows } from "@/lib/moderation-rules";
import { setHidden } from "@/lib/moderation-queue";
import { DIGITAL_MAX, DIGITAL_STOCK, LIVE_LIMIT, TIER_LABEL, needsReview } from "@/lib/market-tiers";
import { liveCount, tiersFor } from "@/lib/market-seller";
import { PROMO_MAX_DAYS, PROMO_MAX_PRICE, isPromoted, promoOffer, promoRefusal } from "@/lib/market-promo";
import { post } from "@/lib/wallet";
import { crossBuyRefusal, offerRefusal, orderVisible } from "@/lib/market-cross";

async function crossOn(schoolId: string) {
  const sc = await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId), columns: { settings: true } });
  return !!sc?.settings.market?.crossSchool;
}
async function currencyAt(schoolId: string) {
  return (await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId), columns: { currency: true } }))?.currency ?? "UGX";
}

const CATEGORIES = ["books", "notes", "uniform", "stationery", "tutoring", "sports", "other"] as const;
const done = (id?: string) => { revalidatePath("/market"); revalidatePath("/wallet"); if (id) revalidatePath(`/market/orders/${id}`); };
const role = (ctx: Ctx) => [...ctx.roles][0] ?? "user";

async function marketCtx() {
  const ctx = await requirePerm("market.use");
  await assertFeature(ctx.school.id, "marketplace");
  await assertFeature(ctx.school.id, "wallets");
  return ctx;
}

export async function createListing(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await marketCtx();
    const v = z.object({
      title: z.string().trim().min(3, "Give it a title").max(80), description: z.string().trim().min(5, "Describe it").max(2000),
      category: z.enum(CATEGORIES), price: z.coerce.number().int("Whole amounts only").min(500, "At least 500").max(5_000_000),
      quantity: z.coerce.number().int().min(1).max(100), ageRating: z.enum(AGE_RATINGS).catch("all").default("all"),
      kind: z.enum(["physical", "digital"]).catch("physical").default("physical"),
    }).parse(Object.fromEntries(fd));
    const crossSchool = readField(fd, "crossSchool", flag);
    const digital = v.kind === "digital";
    const content = digital ? readField(fd, "digitalContent", text(DIGITAL_MAX)).trim() : "";
    if (digital && content.length < 20) throw new UserError("Write the digital item itself (at least 20 characters). Buyers read it once they've paid.");
    if (digital && !readField(fd, "ownWork", flag)) throw new UserError("Tick the box to confirm the digital item is your own work.");
    if (digital && v.category === "tutoring") throw new UserError("Tutoring isn't a digital item. List it as a session instead.");
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const age = ageOfStudent(st);
    const w = await ensureWallet(ctx.user.id, ctx.school.id);
    if (w.frozen) throw new UserError("Your wallet is frozen, so you can't sell right now.");
    const rule = sellerRule(age, w.sellingAllowed);
    if (!rule.ok) throw new UserError(rule.reason!);
    const tier = (await tiersFor(ctx.school.id, [ctx.user.id])).get(ctx.user.id)!;
    if (await liveCount(ctx.school.id, ctx.user.id) >= LIVE_LIMIT[tier]) throw new UserError(`${TIER_LABEL[tier]}s can have ${LIVE_LIMIT[tier]} listings up at once. Remove one or wait for it to sell.`);
    const review = needsReview(rule.review, tier);
    if (!ratingAllows(v.ageRating, age)) throw new UserError("You can't list for an age group older than you.");
    if (crossSchool) { const why = offerRefusal({ schoolOn: !!ctx.school.settings.market?.crossSchool, kind: v.kind, sellerAge: age }); if (why) throw new UserError(why); }
    if (age != null && age < 18 && v.category === "tutoring") throw new UserError("Students under 18 can't offer tutoring sessions.");
    const minor = age != null && age < 18;
    const title = await moderate(ctx, "listing", v.title, { minor, studentId: st?.id });
    const description = await moderate(ctx, "listing", v.description, { minor, studentId: st?.id });
    const digitalContent = digital ? await moderate(ctx, "digital item", content, { minor, studentId: st?.id }) : null;
    const [l] = await db.insert(s.listings).values({ schoolId: ctx.school.id, sellerId: ctx.user.id, title, description, category: v.category, price: v.price, quantity: digital ? DIGITAL_STOCK : v.quantity, ageRating: v.ageRating, status: review ? "pending_review" : "live", sellerIsMinor: minor, kind: v.kind, digitalContent, crossSchool }).returning();
    await audit(ctx, "market.list", "listing", l.id, { price: v.price, kind: v.kind, tier, crossSchool });
    done();
    return review ? (rule.review ? "Sent for review. A teacher checks every listing by a student before it goes live." : "Sent for review. Your listings are checked first for a while, after two orders were refunded to buyers.") : "Your listing is live.";
  });
}

export async function reviewListing(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("market.manage");
    const l = await db.query.listings.findFirst({ where: and(eq(s.listings.id, z.uuid().parse(fd.get("listingId"))), eq(s.listings.schoolId, ctx.school.id)) });
    if (!l || l.status !== "pending_review") throw new UserError("Nothing to review.");
    const ok = readField(fd, "approve", flag);
    const note = readField(fd, "note", text(1000)).trim() || null;
    if (!ok && !note) throw new UserError("Say why it was rejected, so the seller can fix it.");
    await db.update(s.listings).set({ status: ok ? "live" : "rejected", reviewedBy: ctx.user.id, reviewNote: note }).where(eq(s.listings.id, l.id));
    await audit(ctx, ok ? "market.approve" : "market.reject", "listing", l.id, { note });
    done();
    return ok ? "Approved and live." : "Rejected.";
  });
}

export async function removeListing(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("market.use", "market.manage");
    const l = await db.query.listings.findFirst({ where: and(eq(s.listings.id, z.uuid().parse(fd.get("listingId"))), eq(s.listings.schoolId, ctx.school.id)) });
    if (!l) throw new UserError("Not found");
    if (l.sellerId !== ctx.user.id && !ctx.perms.has("market.manage")) throw new Forbidden();
    if (l.sellerId === ctx.user.id) {
      await db.update(s.listings).set({ status: "removed", reviewedBy: ctx.user.id, reviewNote: null }).where(eq(s.listings.id, l.id));
      await audit(ctx, "market.remove", "listing", l.id);
    } else {
      // The school taking a listing down: the seller is told and can appeal (C-EDU-056).
      await setHidden(ctx, "listing", l.id, true, readField(fd, "reason", text(300)).trim() || "Taken down by the school");
    }
    done();
    return "Removed. Orders already paid carry on.";
  });
}

export async function buy(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await marketCtx();
    const listingId = z.uuid().parse(fd.get("listingId"));
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const age = ageOfStudent(st);
    if (age != null && age < 13) throw new UserError("Ask your parent to buy this for you.");
    const by = { id: ctx.user.id, role: role(ctx) };
    const wallet = await ensureWallet(ctx.user.id, ctx.school.id);
    const r = await db.transaction(async (tx) => {
      const [l] = await tx.select().from(s.listings).where(eq(s.listings.id, listingId)).for("update");
      if (!l) throw new UserError("This item is no longer available.");
      const cross = l.schoolId !== ctx.school.id;
      if (cross) {
        // Selling across schools (C-EDU-076): both schools must have joined, and only adults' digital items travel.
        const why = crossBuyRefusal({ buyerSchoolOn: !!ctx.school.settings.market?.crossSchool, sellerSchoolOn: await crossOn(l.schoolId), crossSchool: l.crossSchool, kind: l.kind, sellerIsMinor: l.sellerIsMinor, status: l.status, buyerCurrency: ctx.school.currency, sellerCurrency: await currencyAt(l.schoolId) });
        if (why) throw new UserError(why);
      }
      if (l.status !== "live" || l.quantity < 1 || !ratingAllows(l.ageRating, age)) throw new UserError("This item is no longer available.");
      if (l.sellerId === ctx.user.id) throw new UserError("You can't buy your own item.");
      if (l.kind === "digital") {
        const had = await tx.select({ state: s.purchases.state }).from(s.purchases).where(and(eq(s.purchases.listingId, l.id), eq(s.purchases.buyerId, ctx.user.id)));
        if (had.some((x) => !["VOIDED", "CANCELLED", "REFUNDED"].includes(x.state))) throw new UserError("You already have this digital item. Open it from My orders.");
      }
      const w = await lockWallet(tx, wallet.id);
      const check = spendCheck({ balance: await balanceOf(w.id, tx), frozen: w.frozen, dailyLimit: w.dailyLimit, approveAbove: w.approveAbove, spentToday: await spentToday(w.id, tx) }, l.price);
      if (check !== "ok" && check !== "approval") throw new UserError(check);
      await tx.update(s.listings).set({ quantity: l.quantity - 1, status: l.quantity - 1 === 0 ? "sold_out" : "live" }).where(eq(s.listings.id, l.id));
      const [p] = await tx.insert(s.purchases).values({ schoolId: l.schoolId, buyerSchoolId: cross ? ctx.school.id : null, listingId: l.id, buyerId: ctx.user.id, sellerId: l.sellerId, amount: l.price, fee: feeOf(l.price) }).returning();
      await tx.insert(s.purchaseEvents).values({ purchaseId: p.id, from: null, to: "PENDING", by: ctx.user.id });
      if (check === "approval") return { p, waiting: true };
      const paid = await capture(tx, p, w.id, by);
      return { p: paid, waiting: false, digital: await deliverDigital(tx, paid, ctx.user.id) };
    });
    await audit(ctx, "market.buy", "purchase", r.p.id, { amount: r.p.amount, waiting: r.waiting, crossSchool: r.p.buyerSchoolId != null });
    done();
    return r.waiting ? "Sent to your parent to approve. Nothing is paid until they do." : "digital" in r && r.digital
      ? `Paid ${formatUGX(r.p.amount, ctx.school.currency)}. Open the order to read it. You have 48 hours to raise a problem before the seller is paid.`
      : `Paid ${formatUGX(r.p.amount, ctx.school.currency)}. The money is held safely until you confirm you've received the item.`;
  });
}

/** Steps on an order by the buyer or seller. */
export async function orderAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await marketCtx();
    const id = z.uuid().parse(fd.get("purchaseId"));
    const step = z.enum(["handed_over", "received", "cancel", "dispute", "respond"]).parse(fd.get("step"));
    const by = { id: ctx.user.id, role: role(ctx) };
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const minor = (ageOfStudent(st) ?? 99) < 18;
    const text = step === "dispute" || step === "respond"
      ? await moderate(ctx, "market dispute", z.string().trim().min(5, "Explain in a few words").max(2000).parse(fd.get("text")), { minor, studentId: st?.id }) : null;
    const msg = await db.transaction(async (tx) => {
      let p = await lockPurchase(tx, id);
      if (!orderVisible(p, ctx.school.id, ctx.user.id)) throw new UserError("Not found");
      const buyer = p.buyerId === ctx.user.id, seller = p.sellerId === ctx.user.id;
      switch (step) {
        case "handed_over":
          if (!seller || p.state !== "CAPTURED" || p.handedOverAt) throw new UserError("Only the seller can mark a paid order as handed over, once.");
          await tx.update(s.purchases).set({ handedOverAt: new Date() }).where(eq(s.purchases.id, p.id));
          await tx.insert(s.purchaseEvents).values({ purchaseId: p.id, from: p.state, to: p.state, by: ctx.user.id, note: "Seller handed the item over" });
          return "Marked as handed over. The buyer has 48 hours to confirm or raise a problem; then you're paid automatically.";
        case "received":
          if (!buyer || p.state !== "CAPTURED") throw new UserError("Only the buyer can confirm a paid order.");
          p = await move(tx, p, "DELIVERY_CONFIRMED", by, "Buyer confirmed receipt");
          await settle(tx, p, by);
          return "Thanks. The seller has been paid.";
        case "cancel":
          if (p.state === "PENDING" && buyer) { await move(tx, p, "VOIDED", by, "Buyer cancelled before approval"); await returnStock(tx, p.listingId); return "Cancelled. Nothing was paid."; }
          if (p.state !== "CAPTURED" || p.handedOverAt || !(buyer || seller)) throw new UserError("An order can be cancelled only before the item is handed over.");
          p = await move(tx, p, "CANCELLED", by, `${buyer ? "Buyer" : "Seller"} cancelled before hand-over`);
          await refund(tx, p, by);
          await returnStock(tx, p.listingId);
          return "Cancelled. The buyer's money is back in their wallet.";
        case "dispute":
          if (!buyer || p.state !== "CAPTURED") throw new UserError("Only the buyer can raise a problem on a paid order that isn't confirmed yet.");
          p = await move(tx, p, "DISPUTED", by, text!);
          await tx.update(s.purchases).set({ disputeReason: text, disputedAt: new Date() }).where(eq(s.purchases.id, p.id));
          return "Problem raised. The money stays in escrow. The seller has 48 hours to answer; if they don't, you get a refund.";
        case "respond":
          if (!seller || p.state !== "DISPUTED" || p.respondedAt) throw new UserError("Only the seller can answer, once.");
          await tx.update(s.purchases).set({ sellerResponse: text, respondedAt: new Date() }).where(eq(s.purchases.id, p.id));
          await tx.insert(s.purchaseEvents).values({ purchaseId: p.id, from: p.state, to: p.state, by: ctx.user.id, note: "Seller answered the dispute" });
          return "Answer sent. The school will decide.";
      }
    });
    await audit(ctx, `market.${step}`, "purchase", id);
    done(id);
    return msg;
  });
}

/** The school admin decides institution disputes (spec 5.1). The money moves after the appeal window (C-EDU-075). */
export async function resolveDispute(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("market.manage");
    const id = z.uuid().parse(fd.get("purchaseId"));
    const winner = z.enum(["buyer", "seller"]).parse(fd.get("winner"));
    const reason = z.string().trim().min(5, "Record the reason for both sides").parse(fd.get("reason"));
    const by = { id: ctx.user.id, role: "school_admin" };
    await db.transaction(async (tx) => {
      const p = await lockPurchase(tx, id);
      if (p.schoolId !== ctx.school.id || p.state !== "DISPUTED") throw new UserError("No open dispute here.");
      if (p.buyerId === ctx.user.id || p.sellerId === ctx.user.id) throw new Forbidden("You can't decide a dispute you're part of.");
      await move(tx, p, winner === "buyer" ? "DISPUTE_RESOLVED_BUYER" : "DISPUTE_RESOLVED_SELLER", by, reason);
      await tx.update(s.purchases).set({ resolution: `${winner === "buyer" ? "Buyer" : "Seller"} wins: ${reason}`, decidedAt: new Date(), decidedBy: ctx.user.id }).where(eq(s.purchases.id, p.id));
    });
    await audit(ctx, "market.resolve", "purchase", id, { winner, reason });
    done(id);
    return winner === "buyer"
      ? `Decided for the buyer. They're refunded in ${APPEAL_HOURS} hours unless the seller appeals.`
      : `Decided for the seller. They're paid in ${APPEAL_HOURS} hours unless the buyer appeals.`;
  });
}

/** The side a dispute decision went against asks for it to be looked at again, once, within the window. */
export async function appealDecision(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await marketCtx();
    const id = z.uuid().parse(fd.get("purchaseId"));
    const raw = z.string().trim().min(10, "Explain in a sentence or two why the decision is wrong").max(2000).parse(fd.get("reason"));
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const age = ageOfStudent(st);
    const reason = await moderate(ctx, "market appeal", raw, { minor: age != null && age < 18, studentId: st?.id });
    await db.transaction(async (tx) => {
      const p = await lockPurchase(tx, id);
      if (!orderVisible(p, ctx.school.id, ctx.user.id)) throw new UserError("Purchase not found");
      const why = appealRefusal(p, ctx.user.id);
      if (why) throw new UserError(why);
      await tx.update(s.purchases).set({ appealReason: reason, appealedAt: new Date(), appealedBy: ctx.user.id }).where(eq(s.purchases.id, p.id));
      await tx.insert(s.purchaseEvents).values({ purchaseId: p.id, from: p.state, to: p.state, by: ctx.user.id, note: "Decision appealed" });
    });
    await audit(ctx, "market.appeal", "purchase", id);
    done(id);
    return `Appeal sent. The money stays held until another member of staff decides, within ${APPEAL_DECIDE_DAYS} days.`;
  });
}

/** A different manager upholds or overturns the first decision; then the money moves. */
export async function decideAppeal(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("market.manage");
    const id = z.uuid().parse(fd.get("purchaseId"));
    const outcome = z.enum(["upheld", "overturned"]).parse(fd.get("outcome"));
    const note = z.string().trim().min(5, "Record the reason for both sides").max(2000).parse(fd.get("note"));
    const by = { id: ctx.user.id, role: "school_admin" };
    const final = await db.transaction(async (tx) => {
      let p = await lockPurchase(tx, id);
      if (p.schoolId !== ctx.school.id) throw new UserError("Purchase not found");
      const why = appealDecisionRefusal(p, ctx.user.id);
      if (why) throw new UserError(why);
      if (outcome === "overturned") {
        const to = p.state === "DISPUTE_RESOLVED_BUYER" ? "DISPUTE_RESOLVED_SELLER" : "DISPUTE_RESOLVED_BUYER";
        p = await move(tx, p, to, by, `Overturned on appeal: ${note}`);
        await tx.update(s.purchases).set({ resolution: `${to === "DISPUTE_RESOLVED_BUYER" ? "Buyer" : "Seller"} wins on appeal: ${note}` }).where(eq(s.purchases.id, p.id));
      }
      await tx.update(s.purchases).set({ appealOutcome: outcome, appealDecidedBy: ctx.user.id, appealNote: note }).where(eq(s.purchases.id, p.id));
      const before = p.state;
      await finishDecision(tx, p, by, outcome === "upheld" ? `Appeal turned down: ${note}` : undefined);
      return before;
    });
    await audit(ctx, "market.appeal_decide", "purchase", id, { outcome, note });
    done(id);
    return `${outcome === "upheld" ? "The first decision stands." : "The decision is overturned."} ${final === "DISPUTE_RESOLVED_BUYER" ? "The buyer has been refunded." : "The seller has been paid."}`;
  });
}

/** The school's offer for promoted listings (C-EDU-074). A price of 0 switches it off. */
export async function savePromoSettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("market.manage");
    await assertFeature(ctx.school.id, "marketplace");
    const v = z.object({
      promoPrice: z.coerce.number().int("Whole amounts only").min(0).max(PROMO_MAX_PRICE, `At most ${PROMO_MAX_PRICE.toLocaleString("en-GB")}`),
      promoDays: z.coerce.number().int().min(1, "At least 1 day").max(PROMO_MAX_DAYS, `At most ${PROMO_MAX_DAYS} days`),
    }).parse(Object.fromEntries(fd));
    if (v.promoPrice > 0 && v.promoPrice < 500) throw new UserError("Set at least 500, or 0 to switch promotion off.");
    const school = (await db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id) }))!;
    await db.update(s.schools).set({ settings: { ...school.settings, market: { ...school.settings.market, promoPrice: v.promoPrice, promoDays: v.promoDays } } }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "market.promo_settings", "school", ctx.school.id, v);
    done();
    return v.promoPrice ? `Sellers can promote a listing for ${formatUGX(v.promoPrice, ctx.school.currency)} for ${v.promoDays} days.` : "Promoted listings are switched off.";
  });
}

/** A seller pays from their wallet to show a live listing first for the school's set number of days. The money goes to the platform fees account. */
export async function promoteListing(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await marketCtx();
    const listingId = z.uuid().parse(fd.get("listingId"));
    const school = (await db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id) }))!;
    const offer = promoOffer(school.settings.market);
    const age = ageOfStudent(await studentOf(ctx.user.id, ctx.school.id));
    const wallet = await ensureWallet(ctx.user.id, ctx.school.id);
    const until = await db.transaction(async (tx) => {
      // One promotion at a time per school, so the places can't be overbooked.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"promo:" + ctx.school.id}))`);
      const [l] = await tx.select().from(s.listings).where(and(eq(s.listings.id, listingId), eq(s.listings.schoolId, ctx.school.id))).for("update");
      if (!l) throw new UserError("Not found");
      if (l.sellerId !== ctx.user.id) throw new Forbidden("Only the seller can promote a listing.");
      const now = new Date();
      const [{ n }] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(s.listings).where(and(eq(s.listings.schoolId, ctx.school.id), eq(s.listings.status, "live"), gt(s.listings.promotedUntil, now)));
      const w = await lockWallet(tx, wallet.id);
      const why = promoRefusal({ offer, sellerAge: age, status: l.status, promoted: isPromoted(l, now), slotsTaken: n, balance: await balanceOf(w.id, tx), frozen: w.frozen });
      if (why) throw new UserError(why);
      await post(tx, [
        { account: "wallet", walletId: w.id, amount: -offer!.promoPrice, category: "fee" },
        { account: "platform_fees", amount: offer!.promoPrice, category: "fee" },
      ], { memo: `Promoted listing: ${l.title}`.slice(0, 200), by: ctx.user.id, role: role(ctx) });
      const end = new Date(now.getTime() + offer!.promoDays * 86400_000);
      await tx.update(s.listings).set({ promotedUntil: end }).where(eq(s.listings.id, l.id));
      return end;
    });
    await audit(ctx, "market.promote", "listing", listingId, { price: offer!.promoPrice, until: until.toISOString() });
    done();
    const untilDay = until.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Kampala" });
    return `Promoted for ${formatUGX(offer!.promoPrice, ctx.school.currency)}. It shows first until ${untilDay}.`;
  });
}

/** A school joins or leaves selling across EDUCOM schools (C-EDU-076). Leaving stops new orders both ways; orders already paid carry on. */
export async function saveCrossSchool(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("market.manage");
    await assertFeature(ctx.school.id, "marketplace");
    const on = readField(fd, "on", flag);
    const school = (await db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id) }))!;
    await db.update(s.schools).set({ settings: { ...school.settings, market: { ...school.settings.market, crossSchool: on } } }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "market.cross_school", "school", ctx.school.id, { on });
    done();
    return on ? "Your school has joined. Adults can offer digital items to other schools that have joined, and your community can buy theirs." : "Your school has left selling across schools. Orders already paid carry on.";
  });
}

/** The seller offers one of their listings to other schools, or stops. */
export async function offerToSchools(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await marketCtx();
    const listingId = z.uuid().parse(fd.get("listingId"));
    const on = readField(fd, "on", flag);
    const l = await db.query.listings.findFirst({ where: and(eq(s.listings.id, listingId), eq(s.listings.schoolId, ctx.school.id)) });
    if (!l) throw new UserError("Not found");
    if (l.sellerId !== ctx.user.id) throw new Forbidden("Only the seller can change this.");
    if (on) { const why = offerRefusal({ schoolOn: !!ctx.school.settings.market?.crossSchool, kind: l.kind, sellerAge: ageOfStudent(await studentOf(ctx.user.id, ctx.school.id)) }); if (why) throw new UserError(why); }
    await db.update(s.listings).set({ crossSchool: on }).where(eq(s.listings.id, l.id));
    await audit(ctx, "market.offer_schools", "listing", l.id, { on });
    done();
    return on ? "Offered to other schools that have joined." : "Now only for your own school.";
  });
}
