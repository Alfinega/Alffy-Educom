import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { domainsToConnect } from "@/lib/site";
import { RowAction } from "@/components/quick-form";
import { markDomainConnected } from "../../website/actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("School domains") };
}
const when = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d) : "");

/** EDUCOM staff: schools' own domains that passed the ownership check (C-EDU-086). Add each to EDUCOM's host, then mark it connected. */
export default async function Domains() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin") redirect("/dashboard");
  const rows = await domainsToConnect();
  return (
    <div className="space-y-4">
      <div><h1 className="h1">{t("School domains")}</h1>
        <p className="muted">{t("Domains schools have proved they own. If EDUCOM's host key isn't set (VERCEL_API_TOKEN and VERCEL_PROJECT_ID), add each one to the EDUCOM project on the host, then mark it connected here.")}</p></div>
      {rows.length ? <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>{t("Domain")}</th><th>{t("School")}</th><th>{t("Proved")}</th><th>{t("Status")}</th><th /></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="font-mono">{r.domain}</td><td>{r.school}</td><td>{when(r.verifiedAt)}</td><td>{r.status === "connected" ? t("Connected") : t("Waiting")}</td>
          <td><RowAction action={markDomainConnected} hidden={{ id: r.id, connected: r.status === "connected" ? "0" : "1" }} label={r.status === "connected" ? t("Mark not connected") : t("Mark connected")} /></td></tr>)}</tbody></table></div>
        : <p className="muted text-sm">{t("No domains waiting.")}</p>}
    </div>
  );
}
