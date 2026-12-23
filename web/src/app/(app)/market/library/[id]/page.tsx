import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage, requireModule } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { idParam } from "@/lib/ids";
import { ActionForm, Submit } from "@/components/action-form";
import { ratingsFor } from "@/lib/moderation-rules";
import { viewerAge } from "@/lib/moderation-queue";
import { LIB_DAYS, SCOPE_LABEL, type Scope } from "@/lib/library-rules";
import { libraryView } from "@/lib/library";
import { ageOfStudent, studentOf } from "@/lib/wallet";
import { subscribeLibrary } from "../actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Library") };
}
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Kampala" });

export default async function Library({ params }: PageProps<"/market/library/[id]">) {
  const { t } = await getT();
  const ctx = await requirePage("market.use", "market.manage");
  requireModule(ctx, "marketplace");
  const creatorId = idParam((await params).id);
  const view = await libraryView(ctx, creatorId, ratingsFor(await viewerAge(ctx)), ageOfStudent(await studentOf(ctx.user.id, ctx.school.id)));
  if (!view) notFound();
  const { creatorName, plan, sub, own, canRead, items, offers, subs } = view;

  return (
    <div className="space-y-6">
      <Link href="/market" className="text-sm text-stone-500">{t("← Marketplace")}</Link>
      <div><h1 className="h1">{creatorName}{t("'s library")}</h1>
        <p className="muted">{plan?.active ? fill(t("%s for %s days gives you every digital item %s here%s."), formatUGX(plan.monthlyPrice, ctx.school.currency), LIB_DAYS, own ? "you sell" : "they sell", plan.seatPrice ? `. A department or the whole school can join at ${formatUGX(plan.seatPrice, ctx.school.currency)} a person` : "") : t("This library isn't open to subscribers.")}</p></div>

      {sub && <p className="card text-sm" data-testid="covered">{t("You're covered until")}{" "}{day(sub.endsAt)}{sub.scope === "person" ? "" : ` through ${sub.scope === "school" ? "the school's" : "your department's"} subscription`}{t(". It doesn't renew by itself.")}</p>}
      {offers.length > 0 && (
        <section className="card space-y-2 text-sm" aria-labelledby="join">
          <h2 id="join" className="font-semibold">{sub ? t("Add another month") : t("Subscribe")}</h2>
          {offers.map((o) => (
            <ActionForm key={o.scope} action={subscribeLibrary} className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
              <input type="hidden" name="creatorId" value={creatorId} /><input type="hidden" name="scope" value={o.scope} /><input type="hidden" name="expect" value={o.price} />
              <span><b>{t(SCOPE_LABEL[o.scope])}</b>{o.scope !== "person" ? ` · ${o.seats} ${o.seats === 1 ? "person" : "people"}` : ""} · {formatUGX(o.price, ctx.school.currency)} for {LIB_DAYS} days</span>
              <Submit className="btn btn-sm">{t("Pay")}{" "}{formatUGX(o.price, ctx.school.currency)}</Submit>
            </ActionForm>
          ))}
          <p className="muted text-xs">{t("Paid from your wallet straight away; there are no refunds for a month already started.")}</p>
        </section>
      )}
      {!plan?.active && !own && !sub && <p className="muted text-sm">{t("You can still buy items one at a time from the marketplace.")}</p>}

      <section className="space-y-3" aria-labelledby="items">
        <h2 id="items" className="text-lg font-semibold">{t("Items (")}{items.length})</h2>
        {items.map((l) => (
          <article key={l.id} className="card space-y-1 text-sm" data-testid="library-item">
            <div className="flex justify-between gap-2"><b>{l.title}</b><span className="muted">{formatUGX(l.price, ctx.school.currency)}{" "}{t("on its own")}</span></div>
            <p className="muted">{l.description}</p>
            {canRead && l.digitalContent ? <div className="whitespace-pre-wrap rounded bg-stone-50 p-3" data-testid="library-content">{l.digitalContent}</div> : <p className="muted text-xs">{t("Subscribe or buy it to read it.")}</p>}
          </article>
        ))}
        {!items.length && <p className="muted">{t("No digital items yet.")}</p>}
      </section>

      {subs.length > 0 && (
        <section className="card text-sm" aria-labelledby="subs"><h2 id="subs" className="mb-2 font-semibold">{t("Subscriptions running now (")}{subs.length})</h2>
          <ul className="space-y-1">{subs.map((x) => <li key={x.id}>{t(SCOPE_LABEL[x.scope as Scope])}{x.department ? ` (${x.department})` : ""} · {x.seats} {x.seats === 1 ? "person" : "people"}{" "}{t("· until")}{" "}{day(x.endsAt)}</li>)}</ul></section>
      )}
    </div>
  );
}
