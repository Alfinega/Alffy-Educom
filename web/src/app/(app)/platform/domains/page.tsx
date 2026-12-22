import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { domainsToConnect } from "@/lib/site";
import { RowAction } from "@/components/quick-form";
import { markDomainConnected } from "../../website/actions";

export const metadata: Metadata = { title: "School domains" };
const when = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d) : "");

/** EDUCOM staff: schools' own domains that passed the ownership check (C-EDU-086). Add each to EDUCOM's host, then mark it connected. */
export default async function Domains() {
  const ctx = await requireCtx();
  if (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin") redirect("/dashboard");
  const rows = await domainsToConnect();
  return (
    <div className="space-y-4">
      <div><h1 className="h1">School domains</h1>
        <p className="muted">Domains schools have proved they own. If EDUCOM&apos;s host key isn&apos;t set (VERCEL_API_TOKEN and VERCEL_PROJECT_ID), add each one to the EDUCOM project on the host, then mark it connected here.</p></div>
      {rows.length ? <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>Domain</th><th>School</th><th>Proved</th><th>Status</th><th /></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="font-mono">{r.domain}</td><td>{r.school}</td><td>{when(r.verifiedAt)}</td><td>{r.status === "connected" ? "Connected" : "Waiting"}</td>
          <td><RowAction action={markDomainConnected} hidden={{ id: r.id, connected: r.status === "connected" ? "0" : "1" }} label={r.status === "connected" ? "Mark not connected" : "Mark connected"} /></td></tr>)}</tbody></table></div>
        : <p className="muted text-sm">No domains waiting.</p>}
    </div>
  );
}
