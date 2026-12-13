import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";

export const metadata: Metadata = { title: "Demo requests" };

/** Demo requests from the public website. EDUCOM staff (System Master and System Admin) only. */
export default async function Leads() {
  const ctx = await requireCtx();
  if (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin") redirect("/denied");
  const rows = await db.select().from(s.leads).orderBy(desc(s.leads.createdAt)).limit(500);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Demo requests</h1><p className="muted">Schools that asked for a demo on the website, newest first.</p></div>
      <div className="card">
        {rows.length === 0 ? <p className="muted">No requests yet.</p> : (
          <table className="table">
            <thead><tr><th>When</th><th>School</th><th>Pupils</th><th>Contact</th><th>Message</th></tr></thead>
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
    </div>
  );
}
