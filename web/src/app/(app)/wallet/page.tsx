import type { Metadata } from "next";
import { methodsAccepted } from "@/lib/school-prefs";
import { and, desc, eq, sum } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { members } from "@/lib/people";
import { myStudents } from "@/lib/queries";
import { ageOn } from "@/lib/community-rules";
import { balanceOf, balancesOf, ensureWallet, spentToday } from "@/lib/wallet";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { confirmTopup, decidePurchase, freezeWallet, requestTopup, setControls } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Wallet") };
}
const when = (d: Date, loc = "en-GB") => d.toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
const CAT: Record<string, string> = { topup: "Top-up", escrow_hold: "Paid (held in escrow)", escrow_release: "Sale received", refund: "Refund", fee: "Fee", adjustment: "Adjustment", purchase: "Purchase" };

async function history(walletId: string) {
  return db.select().from(s.walletEntries).where(and(eq(s.walletEntries.account, "wallet"), eq(s.walletEntries.walletId, walletId))).orderBy(desc(s.walletEntries.createdAt)).limit(25);
}

const TOPUP_LABEL: Record<string, string> = { mtn_momo: "MTN Mobile Money", airtel_money: "Airtel Money", cash: "Cash at the bursar" };

async function TopUp({ walletId, label, methods, cur }: { walletId?: string; label: string; methods: string[]; cur: string }) {
  const { t } = await getT();
  return (
    <ActionForm action={requestTopup} resetOnSuccess className="space-y-2">
      {walletId && <input type="hidden" name="walletId" value={walletId} />}
      <div className="grid gap-2 sm:grid-cols-4">
        <div><label className="label" htmlFor={`amt-${walletId ?? "me"}`}>{t("Amount (")}{cur})</label><input id={`amt-${walletId ?? "me"}`} name="amount" type="number" min={500} step={500} defaultValue={10000} className="input" required /><FormFieldError name="amount" /></div>
        <div><label className="label" htmlFor={`m-${walletId ?? "me"}`}>{t("How")}</label><select id={`m-${walletId ?? "me"}`} name="method" className="input">{methods.filter((m) => TOPUP_LABEL[m]).map((m) => <option key={m} value={m}>{TOPUP_LABEL[m]}</option>)}</select></div>
        <div><label className="label" htmlFor={`p-${walletId ?? "me"}`}>{t("Phone (mobile money)")}</label><input id={`p-${walletId ?? "me"}`} name="phone" className="input" placeholder="0772 123456" /><FormFieldError name="phone" /></div>
        <div className="flex items-end"><Submit className="btn w-full">{label}</Submit></div>
      </div>
    </ActionForm>
  );
}

async function History({ rows, cur }: { rows: (typeof s.walletEntries.$inferSelect)[]; cur: string }) {
  const { t } = await getT();
  const loc = await getLoc();
  return (
    <table className="table text-sm"><thead><tr><th>{t("When")}</th><th>{t("What")}</th><th className="text-right">{t("Amount")}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id}><td className="text-xs">{when(r.createdAt, loc)}</td><td>{CAT[r.category] ? t(CAT[r.category]) : r.category} · <span className="muted">{r.memo}</span></td>
        <td className={`text-right font-mono ${r.amount < 0 ? "text-red-700" : "text-green-700"}`}>{r.amount > 0 ? "+" : ""}{formatUGX(r.amount, cur)}</td></tr>)}
        {!rows.length && <tr><td colSpan={3} className="muted text-center">{t("No transactions yet.")}</td></tr>}</tbody></table>
  );
}

export default async function Wallet() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("wallet.use", "wallet.manage");
  requireModule(ctx, "wallets");
  const me = await ensureWallet(ctx.user.id, ctx.school.id);
  const [bal, rows] = await Promise.all([balanceOf(me.id), history(me.id)]);
  const kids = (await myStudents(ctx.school.id, ctx.user.id)).filter((k) => k.userId && k.userId !== ctx.user.id);
  const kidWallets = await Promise.all(kids.map(async (k) => {
    const w = await ensureWallet(k.userId!, ctx.school.id);
    const [b, h, today, pending] = await Promise.all([balanceOf(w.id), history(w.id), spentToday(w.id),
      db.select({ p: s.purchases, title: s.listings.title }).from(s.purchases).innerJoin(s.listings, eq(s.listings.id, s.purchases.listingId)).where(and(eq(s.purchases.buyerId, k.userId!), eq(s.purchases.state, "PENDING")))]);
    return { k, w, b, h, today, pending };
  }));
  const meStudent = await db.query.students.findFirst({ where: and(eq(s.students.userId, ctx.user.id), eq(s.students.schoolId, ctx.school.id)) });
  const under13 = meStudent ? ageOn(meStudent.dateOfBirth) < 13 : false;

  let bursar: React.ReactNode = null;
  if (ctx.perms.has("wallet.manage")) {
    const pending = await db.select({ t: s.walletTopups, owner: s.users.name }).from(s.walletTopups).innerJoin(s.wallets, eq(s.wallets.id, s.walletTopups.walletId)).innerJoin(s.users, eq(s.users.id, s.wallets.userId))
      .where(and(eq(s.walletTopups.schoolId, ctx.school.id), eq(s.walletTopups.status, "pending"))).orderBy(desc(s.walletTopups.createdAt));
    const all = await db.select().from(s.wallets).where(eq(s.wallets.schoolId, ctx.school.id));
    const [names, bals] = await Promise.all([members(ctx.school.id, all.map((w) => w.userId)), balancesOf(all.map((w) => w.id))]);
    // This school's own money only (C-EDU-080: schools keep different currencies, so no EDUCOM-wide total here).
    const [topped] = await db.select({ b: sum(s.walletTopups.amount) }).from(s.walletTopups).where(and(eq(s.walletTopups.schoolId, ctx.school.id), eq(s.walletTopups.status, "cleared")));
    const [held] = await db.select({ b: sum(s.walletEntries.amount) }).from(s.walletEntries).innerJoin(s.purchases, eq(s.purchases.id, s.walletEntries.purchaseId))
      .where(and(eq(s.walletEntries.account, "escrow"), eq(s.purchases.schoolId, ctx.school.id)));
    bursar = (
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Bursar: wallet top-ups")}</h2>
        <p className="muted text-sm">{t("This school:")}{" "}{formatUGX(Number(topped?.b ?? 0), ctx.school.currency)}{" "}{t("topped up in total,")}{" "}{formatUGX(Number(held?.b ?? 0), ctx.school.currency)}{" "}{t("held in escrow for orders not yet finished.")}</p>
        <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>{t("Requested")}</th><th>{t("Wallet of")}</th><th>{t("How")}</th><th>{t("Ref")}</th><th className="text-right">{t("Amount")}</th><th></th></tr></thead>
          <tbody>{pending.map(({ t: x, owner }) => <tr key={x.id}><td className="text-xs">{when(x.createdAt, loc)}</td><td>{owner}</td><td>{t(TOPUP_LABEL[x.method] ?? x.method)}</td><td className="font-mono text-xs">{x.id.slice(0, 8).toUpperCase()}</td><td className="text-right">{formatUGX(x.amount, ctx.school.currency)}</td>
            <td className="space-x-1 whitespace-nowrap"><RowAction action={confirmTopup} hidden={{ topupId: x.id }} label={t("Received")} className="btn btn-sm" /><RowAction action={confirmTopup} hidden={{ topupId: x.id, fail: "1" }} label={t("Not received")} /></td></tr>)}
            {!pending.length && <tr><td colSpan={6} className="muted text-center">{t("No top-ups waiting.")}</td></tr>}</tbody></table></div>
        <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>{t("Wallet of")}</th><th className="text-right">{t("Balance")}</th><th>{t("Status")}</th><th></th></tr></thead>
          <tbody>{all.map((w) => <tr key={w.id}><td>{names.get(w.userId)?.name ?? "?"}</td><td className="text-right">{formatUGX(bals.get(w.id) ?? 0, ctx.school.currency)}</td><td>{w.frozen ? <span className="badge bg-red-100 text-red-800">{t("Frozen:")}{" "}{w.frozenReason}</span> : t("Active")}</td>
            <td>{w.frozen ? <RowAction action={freezeWallet} hidden={{ walletId: w.id, freeze: "0" }} label={t("Unfreeze")} /> : (
              <ActionForm action={freezeWallet} className="flex gap-1"><input type="hidden" name="walletId" value={w.id} /><input type="hidden" name="freeze" value="1" /><input name="reason" aria-label={t("Reason to freeze")} placeholder={t("Reason")} className="input py-1 text-xs" required /><Submit className="btn-secondary btn-sm">{t("Freeze")}</Submit></ActionForm>)}</td></tr>)}</tbody></table></div>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <div><h1 className="h1">{t("Wallet")}</h1><p className="muted">{t("Your balance is worked out from every transaction, never typed in. Marketplace payments are held in escrow until the item reaches the buyer.")}</p></div>
      {ctx.perms.has("wallet.use") && (
        <section className="card space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-semibold">{t("My wallet")}</h2><span className="text-2xl font-semibold" data-testid="my-balance">{formatUGX(bal, ctx.school.currency)}</span></div>
          {me.frozen && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{t("Frozen:")}{" "}{me.frozenReason}</p>}
          {under13 ? <p className="muted text-sm">{t("Your parent looks after your wallet.")}</p> : meStudent ? <p className="muted text-sm">{t("Ask a parent to top up your wallet.")}{me.dailyLimit != null ? fill(t(" Daily spending limit: %s."), formatUGX(me.dailyLimit, ctx.school.currency)) : ""}</p> : <TopUp cur={ctx.school.currency} label={t("Top up")} methods={methodsAccepted(ctx.school.settings)} />}
          <History rows={rows} cur={ctx.school.currency} />
        </section>
      )}
      {kidWallets.map(({ k, w, b, h, today, pending }) => (
        <section key={w.id} className="card space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-semibold">{k.firstName}{t("'s wallet")}</h2><span className="text-2xl font-semibold" data-testid="child-balance">{formatUGX(b, ctx.school.currency)}</span></div>
          <p className="muted text-sm">{t("Spent today:")}{" "}{formatUGX(today, ctx.school.currency)}{w.frozen ? fill(t(" · Frozen: %s"), w.frozenReason) : ""}</p>
          {pending.map(({ p, title }) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm">
              <span className="flex-1">{k.firstName}{" "}{t("wants to buy")}{" "}<b>{title}</b> for {formatUGX(p.amount, ctx.school.currency)}.</span>
              <RowAction action={decidePurchase} hidden={{ purchaseId: p.id, approve: "1" }} label={t("Approve")} className="btn btn-sm" />
              <RowAction action={decidePurchase} hidden={{ purchaseId: p.id, approve: "0" }} label={t("Decline")} />
            </div>
          ))}
          <TopUp cur={ctx.school.currency} walletId={w.id} label={fill(t("Top up %s"), k.firstName)} methods={methodsAccepted(ctx.school.settings)} />
          <ActionForm action={setControls} className="grid gap-2 rounded-lg bg-stone-50 p-3 sm:grid-cols-4">
            <input type="hidden" name="walletId" value={w.id} />
            <div><label className="label" htmlFor={`dl-${w.id}`}>{t("Daily limit (")}{ctx.school.currency}{t(", blank = none)")}</label><input id={`dl-${w.id}`} name="dailyLimit" type="number" min={0} defaultValue={w.dailyLimit ?? ""} className="input" /></div>
            <div><label className="label" htmlFor={`aa-${w.id}`}>{t("Ask me above (")}{ctx.school.currency})</label><input id={`aa-${w.id}`} name="approveAbove" type="number" min={0} defaultValue={w.approveAbove ?? ""} className="input" /></div>
            <div className="space-y-1 pt-5 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="sellingAllowed" defaultChecked={w.sellingAllowed} />{" "}{t("Allow selling (13+)")}</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="frozen" defaultChecked={w.frozen} />{" "}{t("Freeze")}</label>
            </div>
            <div className="flex items-end"><Submit className="btn-secondary w-full">{t("Save controls")}</Submit></div>
          </ActionForm>
          <History rows={h} cur={ctx.school.currency} />
        </section>
      ))}
      {bursar}
    </div>
  );
}
