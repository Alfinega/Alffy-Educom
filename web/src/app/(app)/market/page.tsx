import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { members } from "@/lib/people";
import { FEE_PCT, STATE_LABEL } from "@/lib/community-rules";
import { sweepMarket } from "@/lib/market";
import { balanceOf, ensureWallet } from "@/lib/wallet";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { buy, createListing, offerToSchools, promoteListing, removeListing, reviewListing, saveCrossSchool, savePromoSettings } from "./actions";
import { report } from "../feed/actions";
import { saveCreatorPlan } from "./library/actions";
import { Appeal } from "@/components/appeal";
import { AGE_LABEL, AGE_RATINGS, ratingsFor } from "@/lib/moderation-rules";
import { myAppeals, viewerAge } from "@/lib/moderation-queue";
import { LIVE_LIMIT, TIER_LABEL, shownTier } from "@/lib/market-tiers";
import { tiersFor } from "@/lib/market-seller";
import { PROMO_MAX_DAYS, PROMO_MAX_PRICE, isPromoted, promoOffer, promotedFirst } from "@/lib/market-promo";
import { ageOfStudent, studentOf } from "@/lib/wallet";

export const metadata: Metadata = { title: "Marketplace" };
const promotedOrder = sql`case when ${s.listings.promotedUntil} > now() then 0 else 1 end`;

export default async function Market() {
  const ctx = await requirePage("market.use", "market.manage");
  requireModule(ctx, "marketplace");
  await sweepMarket(ctx.school.id);
  const me = ctx.user.id;
  const wallet = await ensureWallet(me, ctx.school.id);
  const ratings = ratingsFor(await viewerAge(ctx));
  const [bal, live, mine, orders] = await Promise.all([
    balanceOf(wallet.id),
    db.select().from(s.listings).where(and(eq(s.listings.schoolId, ctx.school.id), eq(s.listings.status, "live"), ne(s.listings.sellerId, me), inArray(s.listings.ageRating, ratings))).orderBy(promotedOrder, desc(s.listings.createdAt)).limit(60),
    db.select().from(s.listings).where(and(eq(s.listings.schoolId, ctx.school.id), eq(s.listings.sellerId, me))).orderBy(desc(s.listings.createdAt)),
    db.select({ p: s.purchases, title: s.listings.title }).from(s.purchases).innerJoin(s.listings, eq(s.listings.id, s.purchases.listingId))
      .where(and(or(eq(s.purchases.schoolId, ctx.school.id), eq(s.purchases.buyerSchoolId, ctx.school.id)), or(eq(s.purchases.buyerId, me), eq(s.purchases.sellerId, me)))).orderBy(desc(s.purchases.createdAt)).limit(50),
  ]);
  const manage = ctx.perms.has("market.manage");
  const review = manage ? await db.select().from(s.listings).where(and(eq(s.listings.schoolId, ctx.school.id), eq(s.listings.status, "pending_review"))) : [];
  const disputes = manage ? await db.select({ p: s.purchases, title: s.listings.title }).from(s.purchases).innerJoin(s.listings, eq(s.listings.id, s.purchases.listingId))
    .where(and(eq(s.purchases.schoolId, ctx.school.id), or(eq(s.purchases.state, "DISPUTED"), and(isNotNull(s.purchases.appealedAt), isNull(s.purchases.appealOutcome), inArray(s.purchases.state, ["DISPUTE_RESOLVED_BUYER", "DISPUTE_RESOLVED_SELLER"]))))) : [];
  const names = await members(ctx.school.id, [...new Set([...live, ...review].map((l) => l.sellerId).concat(orders.flatMap((o) => [o.p.buyerId, o.p.sellerId])))]);
  const appeals = await myAppeals(ctx, mine.map((l) => l.id));
  const nm = (id: string) => names.get(id)?.name ?? "Someone";
  const nmOrder = (p: { buyerId: string; sellerId: string; buyerSchoolId: string | null }, who: "buyer" | "seller") =>
    who === "seller" ? names.get(p.sellerId)?.name ?? awayNames.get(p.sellerId) ?? "a seller at another school" : p.buyerSchoolId && p.buyerSchoolId !== ctx.school.id ? "a buyer at another school" : nm(p.buyerId);
  const tiers = await tiersFor(ctx.school.id, [...new Set([me, ...live.map((l) => l.sellerId), ...review.map((l) => l.sellerId)])]);
  const myTier = tiers.get(me)!;
  const school = (await db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id), columns: { settings: true } }))!;
  const offer = promoOffer(school.settings.market);
  const myAge = ageOfStudent(await studentOf(me, ctx.school.id));
  const canPromote = !!offer && (myAge == null || myAge >= 18);
  const shown = promotedFirst(live);
  const crossOn = !!school.settings.market?.crossSchool;
  // Digital items adults in other joined schools offer (C-EDU-076).
  const away = crossOn ? await db.select({ l: s.listings, seller: s.users.name, school: s.schools.name }).from(s.listings)
    .innerJoin(s.schools, eq(s.schools.id, s.listings.schoolId)).innerJoin(s.users, eq(s.users.id, s.listings.sellerId))
    .where(and(ne(s.listings.schoolId, ctx.school.id), eq(s.listings.crossSchool, true), eq(s.listings.status, "live"), eq(s.listings.kind, "digital"), eq(s.listings.sellerIsMinor, false), ne(s.listings.sellerId, me), inArray(s.listings.ageRating, ratings), sql`(${s.schools.settings}->'market'->>'crossSchool')::boolean is true`, eq(s.schools.currency, ctx.school.currency)))
    .orderBy(desc(s.listings.createdAt)).limit(30) : [];
  const awayNames = new Map(away.map((a) => [a.l.sellerId, a.seller]));
  const plans = await db.select().from(s.creatorPlans).where(and(eq(s.creatorPlans.schoolId, ctx.school.id), eq(s.creatorPlans.active, true)));
  const planBy = new Map(plans.map((x) => [x.sellerId, Number(x.monthlyPrice)]));
  const myPlan = (await db.select().from(s.creatorPlans).where(and(eq(s.creatorPlans.schoolId, ctx.school.id), eq(s.creatorPlans.sellerId, me))))[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="h1">Marketplace</h1><p className="muted">Buy and sell within your school. You pay from your wallet; the money is held in escrow until you confirm you&apos;ve got the item. Sellers pay a {FEE_PCT}% fee.</p></div>
        <Link href="/wallet" className="btn-secondary">Wallet: {formatUGX(bal, ctx.school.currency)}</Link>
      </div>

      {manage && (review.length > 0 || disputes.length > 0) && (
        <section className="card space-y-3 border-amber-300">
          <h2 className="font-semibold">For the school to check</h2>
          {review.map((l) => (
            <div key={l.id} className="rounded-lg bg-stone-50 p-3 text-sm">
              <p><b>{l.title}</b> · {formatUGX(l.price, ctx.school.currency)} · by {nm(l.sellerId)} ({l.sellerIsMinor ? "student under 18" : "seller under review"}){l.kind === "digital" && <span className="badge ml-1">Digital</span>}</p><p className="muted whitespace-pre-wrap">{l.description}</p>
              {l.kind === "digital" && l.digitalContent && <details className="mt-1"><summary className="cursor-pointer text-xs text-stone-500">Read the digital item</summary><p className="whitespace-pre-wrap rounded bg-white p-2 text-xs">{l.digitalContent}</p></details>}
              <div className="mt-2 flex flex-wrap gap-2">
                <RowAction action={reviewListing} hidden={{ listingId: l.id, approve: "1" }} label="Approve" className="btn btn-sm" />
                <ActionForm action={reviewListing} className="flex gap-1"><input type="hidden" name="listingId" value={l.id} /><input type="hidden" name="approve" value="0" /><input name="note" aria-label="Why rejected" placeholder="Why rejected" className="input py-1 text-xs" /><Submit className="btn-secondary btn-sm">Reject</Submit></ActionForm>
              </div>
            </div>
          ))}
          {disputes.map(({ p, title }) => <p key={p.id} className="text-sm">{p.state === "DISPUTED" ? "Dispute" : "Appeal"}: <Link className="text-brand-700 underline" href={`/market/orders/${p.id}`}>{title}</Link> ({nm(p.buyerId)} vs {nm(p.sellerId)})</p>)}
        </section>
      )}

      {manage && (
        <ActionForm action={savePromoSettings} className="card flex flex-wrap items-end gap-3 text-sm">
          <div className="w-full"><h2 className="font-semibold">Promoted listings</h2><p className="muted text-xs">Adult sellers can pay from their wallet to show a listing first. Up to 6 at a time. Set the price to 0 to switch it off. Students under 18 can&apos;t promote.</p></div>
          <div><label className="label" htmlFor="promoPrice">Price ({ctx.school.currency})</label><input id="promoPrice" name="promoPrice" type="number" min={0} max={PROMO_MAX_PRICE} step={100} defaultValue={offer?.promoPrice ?? 0} className="input" /><FormFieldError name="promoPrice" /></div>
          <div><label className="label" htmlFor="promoDays">Days shown first</label><input id="promoDays" name="promoDays" type="number" min={1} max={PROMO_MAX_DAYS} defaultValue={offer?.promoDays ?? 7} className="input" /><FormFieldError name="promoDays" /></div>
          <Submit className="btn-secondary">Save</Submit>
        </ActionForm>
      )}
      {manage && (
        <div className="card flex flex-wrap items-center justify-between gap-2 text-sm">
          <div><h2 className="font-semibold">Selling across schools</h2><p className="muted text-xs">{crossOn ? "Your school has joined. Adults can offer digital items to other schools that have joined, and your community can buy theirs." : "Off. When on, adults can offer digital items to other EDUCOM schools that have joined, and your community can buy theirs. Students under 18 only sell inside the school."}</p></div>
          <RowAction action={saveCrossSchool} hidden={{ on: crossOn ? "0" : "1" }} label={crossOn ? "Leave" : "Join"} />
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">For sale</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((l) => (
            <div key={l.id} className={`card flex flex-col gap-2 text-sm${isPromoted(l) ? " border-brand-300" : ""}`}>
              {isPromoted(l) && <span className="badge self-start" data-testid="promoted">Promoted</span>}
              <div className="flex justify-between gap-2"><b>{l.title}</b><span className="whitespace-nowrap font-semibold">{formatUGX(l.price, ctx.school.currency)}</span></div>
              <p className="muted flex-1 whitespace-pre-wrap">{l.description}</p>
              <p className="text-xs text-stone-500">{l.kind === "digital" && <span className="badge mr-1">Digital</span>}{l.category} · {nm(l.sellerId)} {(() => { const shown = shownTier(tiers.get(l.sellerId) ?? "new", me, l.sellerId, manage); return shown ? <span className="badge" data-testid="tier">{TIER_LABEL[shown]}</span> : null; })()} · {l.kind === "digital" ? "read straight after paying" : `${l.quantity} left`}{l.ageRating !== "all" ? ` · ${AGE_LABEL[l.ageRating as keyof typeof AGE_LABEL]}` : ""}</p>
              {ctx.perms.has("market.use") && <RowAction action={buy} hidden={{ listingId: l.id }} label={`Buy for ${formatUGX(l.price, ctx.school.currency)}`} className="btn btn-sm" />}
              {l.kind === "digital" && planBy.has(l.sellerId) && <Link href={`/market/library/${l.sellerId}`} className="text-xs text-brand-700 underline" data-testid="library-link">Or everything they sell, {formatUGX(planBy.get(l.sellerId)!, ctx.school.currency)} a month</Link>}
              {manage ? <RowAction action={removeListing} hidden={{ listingId: l.id }} label="Take down" /> : (
                <details className="text-xs"><summary className="cursor-pointer text-stone-500">Report</summary>
                  <ActionForm action={report} className="mt-1 flex gap-1"><input type="hidden" name="kind" value="listing" /><input type="hidden" name="targetId" value={l.id} />
                    <input name="reason" aria-label="What's wrong" placeholder="What's wrong?" className="input py-1 text-xs" required /><Submit className="btn-secondary btn-sm">Send</Submit></ActionForm></details>)}
            </div>
          ))}
          {!shown.length && <p className="muted">Nothing for sale yet.</p>}
        </div>
      </section>

      {away.length > 0 && (
        <section className="space-y-3" aria-labelledby="away">
          <h2 id="away" className="text-lg font-semibold">From other schools</h2>
          <p className="muted text-xs">Digital items offered by staff and adult sellers at other EDUCOM schools. Their school decides any problem with an order.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {away.map(({ l, seller, school: from }) => (
              <div key={l.id} className="card flex flex-col gap-2 text-sm" data-testid="away-listing">
                <div className="flex justify-between gap-2"><b>{l.title}</b><span className="whitespace-nowrap font-semibold">{formatUGX(l.price, ctx.school.currency)}</span></div>
                <p className="muted flex-1 whitespace-pre-wrap">{l.description}</p>
                <p className="text-xs text-stone-500"><span className="badge mr-1">Digital</span>{l.category} · {seller}, {from}</p>
                {ctx.perms.has("market.use") && <RowAction action={buy} hidden={{ listingId: l.id }} label={`Buy for ${formatUGX(l.price, ctx.school.currency)}`} className="btn btn-sm" />}
              </div>
            ))}
          </div>
        </section>
      )}

      {orders.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">My orders and sales</h2>
          <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>Item</th><th>With</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
            <tbody>{orders.map(({ p, title }) => <tr key={p.id}><td><Link className="text-brand-700 underline" href={`/market/orders/${p.id}`}>{title}</Link></td>
              <td>{p.buyerId === me ? `Bought from ${nmOrder(p, "seller")}` : `Sold to ${nmOrder(p, "buyer")}`}</td><td className="text-right">{formatUGX(p.amount, ctx.school.currency)}</td>
              <td><span className="badge" data-testid={`state-${title}`}>{STATE_LABEL[p.state]}{p.state === "CAPTURED" && p.handedOverAt ? " · handed over" : ""}</span></td></tr>)}</tbody></table></div>
        </section>
      )}

      {ctx.perms.has("market.use") && (
        <section className="grid gap-6 lg:grid-cols-2">
          <ActionForm action={createListing} resetOnSuccess className="card space-y-3">
            <h2 className="font-semibold">Sell something</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" required /><FormFieldError name="title" /></div>
              <div><label className="label" htmlFor="kind">What kind</label><select id="kind" name="kind" className="input"><option value="physical">Something to hand over</option><option value="digital">Digital: notes or a guide the buyer reads here</option></select></div>
              <div><label className="label" htmlFor="category">Category</label><select id="category" name="category" className="input">{["books", "notes", "uniform", "stationery", "tutoring", "sports", "other"].map((c) => <option key={c}>{c}</option>)}</select></div>
              <div><label className="label" htmlFor="price">Price ({ctx.school.currency})</label><input id="price" name="price" type="number" min={500} step={100} className="input" required /><FormFieldError name="price" /></div>
              <div><label className="label" htmlFor="quantity">How many</label><input id="quantity" name="quantity" type="number" min={1} max={100} defaultValue={1} className="input" /></div>
              <div><label className="label" htmlFor="ageRating">Who can see it</label><select id="ageRating" name="ageRating" className="input">{AGE_RATINGS.filter((r) => ratings.includes(r)).map((r) => <option key={r} value={r}>{AGE_LABEL[r]}</option>)}</select></div>
              <div className="sm:col-span-2"><label className="label" htmlFor="description">Description</label><textarea id="description" name="description" className="input min-h-20" required /><FormFieldError name="description" /></div>
              <div className="sm:col-span-2"><label className="label" htmlFor="digitalContent">For a digital item: the item itself</label><textarea id="digitalContent" name="digitalContent" className="input min-h-24" maxLength={20000} placeholder="Only buyers who have paid can read this." />
                <label className="mt-1 block text-xs"><input type="checkbox" name="ownWork" /> This digital item is my own work</label>
                {crossOn && (myAge == null || myAge >= 18) && <label className="mt-1 block text-xs"><input type="checkbox" name="crossSchool" /> Offer it to other EDUCOM schools too</label>}</div>
            </div>
            <p className="muted text-xs">No phone numbers or meeting places: buyers and sellers talk through the order page. Students under 18 need a parent&apos;s permission, and their listings are checked first.</p>
            <Submit>List it</Submit>
          </ActionForm>
          <div className="card space-y-2 text-sm">
            <h2 className="font-semibold">My listings</h2>
            <p className="text-xs text-stone-500"><span className="badge" data-testid="my-tier">{TIER_LABEL[myTier]}</span> You can have {LIVE_LIMIT[myTier]} listings up at once. Clean sales move you up; orders refunded to buyers move you down.</p>
            {mine.map((l) => <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-1">
              <span>{l.title} · {formatUGX(l.price, ctx.school.currency)} · <span className="badge">{l.status.replace("_", " ")}</span>{l.reviewNote ? <span className="muted"> ({l.reviewNote})</span> : null}</span>
              {isPromoted(l) && <span className="badge">Promoted until {l.promotedUntil!.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Kampala" })}</span>}
              {l.crossSchool && <span className="badge">Other schools too</span>}
              {crossOn && (myAge == null || myAge >= 18) && l.kind === "digital" && l.status === "live" && <RowAction action={offerToSchools} hidden={{ listingId: l.id, on: l.crossSchool ? "0" : "1" }} label={l.crossSchool ? "Only my school" : "Offer to other schools"} />}
              {canPromote && l.status === "live" && !isPromoted(l) && <RowAction action={promoteListing} hidden={{ listingId: l.id }} label={`Promote for ${formatUGX(offer!.promoPrice, ctx.school.currency)} (${offer!.promoDays} days)`} />}
              {(l.status === "live" || l.status === "pending_review") && <RowAction action={removeListing} hidden={{ listingId: l.id }} label="Remove" />}
              {(l.status === "removed" || l.status === "rejected") && l.reviewedBy && l.reviewedBy !== me && <Appeal kind="listing" id={l.id} status={appeals.get(`listing:${l.id}`)} />}</div>)}
            {!mine.length && <p className="muted">You haven&apos;t listed anything.</p>}
            {(myAge == null || myAge >= 18) && (
              <ActionForm action={saveCreatorPlan} className="mt-2 space-y-2 rounded-lg bg-stone-50 p-3">
                <h3 className="font-semibold">Your library</h3>
                <p className="muted text-xs">{myPlan?.active ? <>Open at {formatUGX(Number(myPlan.monthlyPrice), ctx.school.currency)} a month. <Link className="underline" href={`/market/library/${me}`}>See it</Link></> : "Let people pay monthly to read every digital item you sell. Months don't renew by themselves."}</p>
                <div className="flex flex-wrap gap-2">
                  <div><label className="label" htmlFor="monthlyPrice">Monthly price ({ctx.school.currency})</label><input id="monthlyPrice" name="monthlyPrice" type="number" min={500} max={500000} step={100} defaultValue={myPlan ? Number(myPlan.monthlyPrice) : undefined} className="input" /></div>
                  <div><label className="label" htmlFor="seatPrice">Per person for groups (optional)</label><input id="seatPrice" name="seatPrice" type="number" min={100} step={50} defaultValue={myPlan?.seatPrice ? Number(myPlan.seatPrice) : undefined} className="input" /></div>
                </div>
                <div className="flex gap-2"><Submit className="btn-secondary btn-sm">{myPlan?.active ? "Update" : "Open my library"}</Submit>{myPlan?.active && <Submit className="btn-secondary btn-sm" name="off" value="1">Close it</Submit>}</div>
              </ActionForm>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
