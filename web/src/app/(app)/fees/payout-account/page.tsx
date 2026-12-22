import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { payoutAccountsOf } from "@/lib/payouts";
import { maskAccount, payoutBlocker, PAYOUT_METHOD_LABEL, type PayoutMethod } from "@/lib/payout-rules";
import { AskAccount, CancelAsked } from "./forms";

export const metadata: Metadata = { title: "Payout account" };
const when = (d: Date | null) => d?.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" }) ?? "";

/** Where EDUCOM pays the school's fees out of escrow (C-EDU-048). Only school admins see or change it. */
export default async function PayoutAccount() {
  const ctx = await requirePage("settings.manage");
  const [{ current, waiting }, past] = await Promise.all([
    payoutAccountsOf(ctx.school.id),
    db.select().from(s.payoutAccounts).where(eq(s.payoutAccounts.schoolId, ctx.school.id)).orderBy(desc(s.payoutAccounts.createdAt)).limit(10),
  ]);
  const blocked = payoutBlocker(current, new Date());
  const show = (a: NonNullable<typeof current>) => `${PAYOUT_METHOD_LABEL[a.method as PayoutMethod]}: ${a.accountName}, ${a.bankName ? `${a.bankName}${a.branch ? ` (${a.branch})` : ""}, ` : ""}${a.accountNumber}`;
  return (
    <div className="space-y-6">
      <div><Link href="/fees" className="text-sm text-stone-500">← Fees</Link><h1 className="h1">Payout account</h1>
        <p className="muted">Where EDUCOM pays the school&apos;s fee collections out of escrow. EDUCOM checks every new account with the school before it is used, and a changed account can only be used 48 hours after that check.</p></div>
      <section className="card space-y-2">
        <h2 className="h2">Account in use</h2>
        {current ? <p className="text-sm">{show(current)}</p> : <p className="muted text-sm">None yet. EDUCOM can&apos;t release fee payouts until an account is checked.</p>}
        {current && blocked && <p className="text-sm text-amber-800">{blocked}</p>}
      </section>
      {waiting ? (
        <section className="card space-y-2">
          <h2 className="h2">Waiting for EDUCOM&apos;s check</h2>
          <p className="text-sm">{show(waiting)}</p>
          <p className="muted text-xs">Asked {when(waiting.createdAt)}. EDUCOM will confirm it with the school, usually by phone on the school&apos;s registered number.</p>
          <CancelAsked id={waiting.id} />
        </section>
      ) : (
        <section className="card space-y-3"><h2 className="h2">{current ? "Change the account" : "Add an account"}</h2><AskAccount /></section>
      )}
      {past.length > 0 && <section className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>Account</th><th>Asked</th><th>Status</th></tr></thead>
        <tbody>{past.map((a) => <tr key={a.id}><td>{a.accountName} · {maskAccount(a.accountNumber)}</td><td>{when(a.createdAt)}</td>
          <td>{a.status === "verified" ? `Checked ${when(a.checkedAt)}` : a.status === "pending" ? "Waiting" : a.status === "replaced" ? "Replaced" : `Not used: ${a.rejectReason ?? ""}`}</td></tr>)}</tbody></table></section>}
    </div>
  );
}
