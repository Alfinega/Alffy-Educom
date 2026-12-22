import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { members } from "@/lib/people";
import { AUTO_CONFIRM_HOURS, SELLER_RESPONSE_HOURS, STATE_LABEL } from "@/lib/community-rules";
import { sweepMarket } from "@/lib/market";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { appealDecision, decideAppeal, orderAction, resolveDispute } from "../../actions";
import { APPEAL_DECIDE_DAYS, appealCloses, appealDecisionRefusal, appealRefusal, isDecided } from "@/lib/market-appeal";
import { idParam } from "@/lib/ids";
import { mayReadDigital } from "@/lib/market-tiers";
import { orderVisible } from "@/lib/market-cross";

export const metadata: Metadata = { title: "Order" };
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export default async function Order({ params }: PageProps<"/market/orders/[id]">) {
  const ctx = await requirePage("market.use", "market.manage");
  const id = idParam((await params).id);
  const pre = await db.query.purchases.findFirst({ where: eq(s.purchases.id, id) });
  if (!pre || !orderVisible(pre, ctx.school.id, ctx.user.id)) notFound();
  await sweepMarket(pre.schoolId);
  const p = (await db.query.purchases.findFirst({ where: eq(s.purchases.id, id) }))!;
  // Managers act only on their own school's orders; a buyer from another school sees theirs here too (C-EDU-076).
  const buyer = p.buyerId === ctx.user.id, seller = p.sellerId === ctx.user.id, manage = ctx.perms.has("market.manage") && p.schoolId === ctx.school.id;
  if (!buyer && !seller && !manage) notFound();
  const [l, events] = await Promise.all([db.query.listings.findFirst({ where: eq(s.listings.id, p.listingId) }), db.select().from(s.purchaseEvents).where(eq(s.purchaseEvents.purchaseId, p.id)).orderBy(asc(s.purchaseEvents.createdAt))]);
  const names = await members(ctx.school.id, [p.buyerId, p.sellerId, ...(p.appealedBy ? [p.appealedBy] : []), ...events.map((e) => e.by).filter((x): x is string => !!x)]);
  const cross = !!p.buyerSchoolId;
  const [otherSchool] = cross ? await db.select({ name: s.schools.name }).from(s.schools).where(eq(s.schools.id, p.buyerSchoolId === ctx.school.id ? p.schoolId : p.buyerSchoolId!)) : [];
  const sellerName = cross && !names.get(p.sellerId) ? (await db.query.users.findFirst({ where: eq(s.users.id, p.sellerId), columns: { name: true } }))?.name : undefined;
  const nm = (u: string | null) => {
    if (!u) return "EDUCOM (automatic)";
    const n = names.get(u)?.name;
    if (n) return n;
    if (u === p.sellerId && sellerName) return `${sellerName} (${otherSchool?.name ?? "another school"})`;
    if (u === p.buyerId && cross) return `a buyer at ${otherSchool?.name ?? "another school"}`;
    return cross ? "staff at the seller's school" : "Someone";
  };
  const digital = l?.kind === "digital";
  const canRead = digital && mayReadDigital(ctx.user.id, p.sellerId, manage, buyer ? [p.state] : []);
  const step = (st: string, label: string, cls?: string) => <RowAction action={orderAction} hidden={{ purchaseId: p.id, step: st }} label={label} className={cls} />;

  return (
    <div className="space-y-6">
      <Link href="/market" className="text-sm text-stone-500">← Marketplace</Link>
      <div><h1 className="h1">{l?.title}</h1><p className="muted">{formatUGX(p.amount, ctx.school.currency)} · bought by {nm(p.buyerId)} from {nm(p.sellerId)} · <span className="badge" data-testid="order-state">{STATE_LABEL[p.state]}</span></p>
        {cross && p.buyerSchoolId === ctx.school.id && <p className="muted text-xs" data-testid="cross-note">Bought from another school. Staff at {otherSchool?.name ?? "the seller's school"} decide any problem with this order.</p>}</div>

      {digital && (canRead && l?.digitalContent
        ? <section className="card space-y-2" aria-labelledby="digital"><h2 id="digital" className="font-semibold">Your digital item</h2><div className="whitespace-pre-wrap rounded bg-stone-50 p-3 text-sm" data-testid="digital-content">{l.digitalContent}</div></section>
        : <p className="card muted text-sm">This is a digital item. You can read it here once the payment goes through.</p>)}
      {p.state === "CAPTURED" && (
        <div className="card space-y-3 text-sm">
          {buyer && (<>
            <p>{digital && p.handedOverAt ? `Your digital item is above. If it isn't what was described, raise a problem within ${AUTO_CONFIRM_HOURS} hours of ${when(p.handedOverAt)}; after that the seller is paid automatically.` : p.handedOverAt ? `The seller says they handed it over on ${when(p.handedOverAt)}. Confirm, or raise a problem within ${AUTO_CONFIRM_HOURS} hours; after that the seller is paid automatically.` : "Your money is held in escrow. Confirm once you have the item."}</p>
            <div className="flex flex-wrap gap-2">{step("received", "I've received it", "btn btn-sm")}{!p.handedOverAt && step("cancel", "Cancel order")}</div>
            <ActionForm action={orderAction} className="space-y-2"><input type="hidden" name="purchaseId" value={p.id} /><input type="hidden" name="step" value="dispute" />
              <label className="label" htmlFor="text">Something wrong?</label><textarea id="text" name="text" className="input min-h-16" placeholder="What happened?" /><FormFieldError name="text" />
              <Submit className="btn-secondary">Raise a problem</Submit></ActionForm>
          </>)}
          {seller && (<>
            <p>The buyer has paid; the money is held in escrow. Hand the item over, then mark it here.</p>
            <div className="flex flex-wrap gap-2">{!p.handedOverAt && step("handed_over", "I've handed it over", "btn btn-sm")}{!p.handedOverAt && step("cancel", "Cancel and refund")}</div>
          </>)}
        </div>
      )}
      {p.state === "PENDING" && buyer && <div className="card text-sm"><p>Waiting for your parent to approve. Nothing has been paid.</p>{step("cancel", "Cancel")}</div>}

      {p.state === "DISPUTED" && (
        <div className="card space-y-3 text-sm">
          <p><b>Problem raised:</b> {p.disputeReason}</p>
          {p.sellerResponse ? <p><b>Seller&apos;s answer:</b> {p.sellerResponse}</p> : <p className="muted">The seller has {SELLER_RESPONSE_HOURS} hours from {when(p.disputedAt!)} to answer. With no answer, the buyer is refunded.</p>}
          {seller && !p.respondedAt && (
            <ActionForm action={orderAction} className="space-y-2"><input type="hidden" name="purchaseId" value={p.id} /><input type="hidden" name="step" value="respond" />
              <label className="label" htmlFor="text">Your answer</label><textarea id="text" name="text" className="input min-h-16" /><FormFieldError name="text" /><Submit className="btn-secondary">Send answer</Submit></ActionForm>
          )}
          {manage && !buyer && !seller && (
            <ActionForm action={resolveDispute} className="space-y-2 rounded-lg bg-stone-50 p-3"><input type="hidden" name="purchaseId" value={p.id} />
              <label className="label" htmlFor="reason">Decision and reason</label><textarea id="reason" name="reason" className="input min-h-16" required /><FormFieldError name="reason" />
              <div className="flex gap-2"><Submit className="btn btn-sm" name="winner" value="buyer">Refund the buyer</Submit><Submit className="btn-secondary btn-sm" name="winner" value="seller">Pay the seller</Submit></div></ActionForm>
          )}
        </div>
      )}
      {p.resolution && <p className="card text-sm"><b>Decision:</b> {p.resolution}</p>}
      {isDecided(p.state) && p.decidedAt && (
        <div className="card space-y-3 text-sm" data-testid="appeal-box">
          {!p.appealedAt && <p>{p.state === "DISPUTE_RESOLVED_BUYER" ? "The buyer is refunded" : "The seller is paid"} on {when(appealCloses(p.decidedAt))} unless {p.state === "DISPUTE_RESOLVED_BUYER" ? "the seller" : "the buyer"} appeals before then. The money stays held until then.</p>}
          {p.appealedAt && <p><b>Appealed</b> by {nm(p.appealedBy)} on {when(p.appealedAt)}: {p.appealReason}<br /><span className="muted">Another member of staff decides. If nobody does within {APPEAL_DECIDE_DAYS} days, the first decision stands.</span></p>}
          {!appealRefusal(p, ctx.user.id) && (
            <ActionForm action={appealDecision} className="space-y-2"><input type="hidden" name="purchaseId" value={p.id} />
              <label className="label" htmlFor="appealReason">Why the decision is wrong</label><textarea id="appealReason" name="reason" className="input min-h-16" required /><FormFieldError name="reason" />
              <Submit className="btn-secondary">Appeal the decision</Submit><p className="muted text-xs">You can appeal once.</p></ActionForm>
          )}
          {manage && p.appealedAt && !appealDecisionRefusal(p, ctx.user.id) && (
            <ActionForm action={decideAppeal} className="space-y-2 rounded-lg bg-stone-50 p-3"><input type="hidden" name="purchaseId" value={p.id} />
              <label className="label" htmlFor="appealNote">Your decision on the appeal, and why</label><textarea id="appealNote" name="note" className="input min-h-16" required /><FormFieldError name="note" />
              <div className="flex gap-2"><Submit className="btn-secondary btn-sm" name="outcome" value="upheld">Keep the first decision</Submit><Submit className="btn btn-sm" name="outcome" value="overturned">Overturn it</Submit></div></ActionForm>
          )}
          {manage && p.appealedAt && p.decidedBy === ctx.user.id && <p className="muted text-xs">You made the first decision, so another member of staff has to decide the appeal.</p>}
        </div>
      )}
      {p.appealOutcome && p.appealOutcome !== "lapsed" && <p className="card text-sm"><b>Appeal {p.appealOutcome === "upheld" ? "turned down" : "upheld, decision overturned"}:</b> {p.appealNote}</p>}
      {p.appealOutcome === "lapsed" && <p className="card text-sm">The appeal wasn&apos;t decided within {APPEAL_DECIDE_DAYS} days, so the first decision stands.</p>}

      <section className="card text-sm"><h2 className="mb-2 font-semibold">History</h2>
        <ol className="space-y-1">{events.map((e) => <li key={e.id}><span className="muted text-xs">{when(e.createdAt)}</span> · {e.from && e.from !== e.to ? `${STATE_LABEL[e.from]} → ` : ""}<b>{STATE_LABEL[e.to]}</b> · {nm(e.by)}{e.note ? ` · ${e.note}` : ""}</li>)}</ol>
        {seller && p.state === "SETTLED" && <p className="mt-2">You received {formatUGX(p.amount - p.fee, ctx.school.currency)} after the {formatUGX(p.fee, ctx.school.currency)} fee.</p>}
      </section>
    </div>
  );
}
