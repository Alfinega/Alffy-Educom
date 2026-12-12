import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";

export const metadata: Metadata = { title: "Audit log" };

export default async function Audit() {
  const ctx = await requirePage("audit.view");
  const rows = await db.select({ a: s.auditLogs, name: s.users.name }).from(s.auditLogs).leftJoin(s.users, eq(s.users.id, s.auditLogs.userId))
    .where(eq(s.auditLogs.schoolId, ctx.school.id)).orderBy(desc(s.auditLogs.createdAt)).limit(200);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Audit log</h1><p className="muted">Every change in this school, newest first. Kept for 7 years.</p></div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
          <tbody>
            {rows.map(({ a, name }) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-xs">{a.createdAt.toLocaleString("en-UG", { timeZone: "Africa/Kampala" })}</td>
                <td className="text-xs">{name ?? "System"}</td>
                <td className="font-mono text-xs">{a.action}</td>
                <td className="text-xs">{a.entity}</td>
                <td className="max-w-md truncate font-mono text-xs text-stone-500" title={JSON.stringify(a.meta)}>{JSON.stringify(a.meta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
