import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { QuickForm, RowAction } from "@/components/quick-form";
import { addIpBlock, liftIpBlock } from "./actions";

export const metadata: Metadata = { title: "Sign-in security" };
const when = (d: Date | null) => d?.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" }) ?? "";

/** Blocked networks and sign-in alerts, for EDUCOM staff (C-EDU-054). */
export default async function Security() {
  const ctx = await requireCtx();
  if (!isSystemStaff(ctx.user.systemRole)) redirect("/dashboard");
  const now = new Date();
  const [blocks, alerts] = await Promise.all([
    db.select().from(s.ipBlocks).where(and(isNull(s.ipBlocks.liftedAt), or(isNull(s.ipBlocks.expiresAt), gt(s.ipBlocks.expiresAt, now)))).orderBy(desc(s.ipBlocks.createdAt)),
    db.select({ a: s.auditLogs, who: s.users.name }).from(s.auditLogs).leftJoin(s.users, eq(s.users.id, s.auditLogs.userId))
      .where(and(inArray(s.auditLogs.action, ["auth.ip_auto_blocked", "auth.impossible_travel"]), gt(s.auditLogs.createdAt, new Date(now.getTime() - 30 * 86_400_000)))).orderBy(desc(s.auditLogs.createdAt)).limit(100),
  ]);
  return (
    <div className="space-y-6">
      <div><Link href="/platform" className="text-sm text-stone-500">← Platform</Link><h1 className="h1">Sign-in security</h1>
        <p className="muted">Networks blocked from signing in, and the last 30 days of alerts. EDUCOM blocks an address for an hour by itself after 20 failed sign-ins from it in 15 minutes, across accounts, and flags sign-ins too far from the last one to travel between.</p></div>
      <section className="card space-y-3">
        <h2 className="h2">Blocked networks ({blocks.length})</h2>
        {blocks.length ? (
          <table className="table"><thead><tr><th>Range</th><th>Why</th><th>Until</th><th></th></tr></thead>
            <tbody>{blocks.map((b) => (
              <tr key={b.id}><td className="font-mono text-xs">{b.cidr}</td><td>{b.reason}{b.auto && <span className="badge ml-2">automatic</span>}</td><td>{b.expiresAt ? when(b.expiresAt) : "Until lifted"}</td>
                <td><RowAction action={liftIpBlock} hidden={{ id: b.id }} label="Lift" /></td></tr>
            ))}</tbody></table>
        ) : <p className="muted text-sm">No networks are blocked.</p>}
        <QuickForm action={addIpBlock} cols={3} submit="Block" fields={[
          { name: "cidr", label: "Address or range", placeholder: "41.210.0.0/16" },
          { name: "reason", label: "Why" },
          { name: "hours", label: "Hours (0 = until lifted)", type: "number", defaultValue: "24" },
        ]} />
      </section>
      <section className="card space-y-2">
        <h2 className="h2">Alerts</h2>
        {!alerts.length && <p className="muted text-sm">No alerts in the last 30 days.</p>}
        {alerts.map(({ a, who }) => {
          const m = a.meta as Record<string, unknown>;
          return <p key={a.id} className="text-sm"><span className="muted">{when(a.createdAt)}</span> · {a.action === "auth.ip_auto_blocked" ? `Address ${String(m.ip)} blocked for an hour after many failed sign-ins` : `${who ?? "Someone"} signed in from ${String(m.to ?? "somewhere")}, ${String(m.km)} km from ${String(m.from)} in ${String(m.hours)} h`}</p>;
        })}
      </section>
    </div>
  );
}
