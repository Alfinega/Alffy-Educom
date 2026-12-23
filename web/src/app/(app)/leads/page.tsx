import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Demo requests and messages") };
}

/** Demo requests from the public website. EDUCOM staff (System Master and System Admin) only. */
export default async function Leads() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin") redirect("/denied");
  const [rows, inquiries] = await Promise.all([
    db.select().from(s.leads).orderBy(desc(s.leads.createdAt)).limit(500),
    db.select().from(s.inquiries).orderBy(desc(s.inquiries.createdAt)).limit(500),
  ]);
  const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Demo requests")}</h1><p className="muted">{t("Schools that asked for a demo on the website, newest first.")}</p></div>
      <div className="card">
        {rows.length === 0 ? <p className="muted">{t("No requests yet.")}</p> : (
          <table className="table">
            <thead><tr><th>{t("When")}</th><th>{t("School")}</th><th>{t("Pupils")}</th><th>{t("Contact")}</th><th>{t("Message")}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td className="text-xs">{r.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" })}</td>
                <td className="font-medium">{r.school}</td><td>{r.students ?? "—"}</td>
                <td className="text-xs"><div>{r.name}{r.role ? `, ${r.role}` : ""}</div><a className="text-brand-700 underline" href={`mailto:${r.email}`}>{r.email}</a>{r.phone && <div>{r.phone}</div>}</td>
                <td className="max-w-sm text-xs">{r.message}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <div><h2 className="h2">{t("Messages")}</h2><p className="muted">{t("Questions sent through the Contact page, newest first. Each one was also emailed to the team inbox.")}</p></div>
      <div className="card">
        {inquiries.length === 0 ? <p className="muted">{t("No messages yet.")}</p> : (
          <table className="table">
            <thead><tr><th>{t("When")}</th><th>{t("Topic")}</th><th>{t("From")}</th><th>{t("Message")}</th></tr></thead>
            <tbody>{inquiries.map((r) => (
              <tr key={r.id}>
                <td className="text-xs">{when(r.createdAt)}</td>
                <td className="font-medium">{r.topic}</td>
                <td className="text-xs"><div>{r.name}{r.organisation ? `, ${r.organisation}` : ""}</div><a className="text-brand-700 underline" href={`mailto:${r.email}`}>{r.email}</a>{r.phone && <div>{r.phone}</div>}</td>
                <td className="max-w-md whitespace-pre-wrap text-xs">{r.message}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
