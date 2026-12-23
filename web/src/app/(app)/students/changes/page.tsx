import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { openHealth } from "@/lib/pii";
import { CHANGE_LABEL, describeChanges } from "@/lib/parent-requests";
import { DecideForm } from "./decide-form";
import { getT } from "@/lib/i18n";
import { getLoc } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Details change requests") };
}

/** Parents' requests to correct details, for the office to check and apply (C-EDU-038). */
export default async function ChangeRequests() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("students.manage");
  const [pending, recent] = await Promise.all([
    db.select({ r: s.profileChangeRequests, st: s.students, g: s.guardians }).from(s.profileChangeRequests)
      .innerJoin(s.students, eq(s.students.id, s.profileChangeRequests.studentId)).innerJoin(s.guardians, eq(s.guardians.id, s.profileChangeRequests.guardianId))
      .where(and(eq(s.profileChangeRequests.schoolId, ctx.school.id), eq(s.profileChangeRequests.status, "pending"))).orderBy(s.profileChangeRequests.createdAt),
    db.select({ r: s.profileChangeRequests, st: s.students }).from(s.profileChangeRequests).innerJoin(s.students, eq(s.students.id, s.profileChangeRequests.studentId))
      .where(and(eq(s.profileChangeRequests.schoolId, ctx.school.id), inArray(s.profileChangeRequests.status, ["approved", "rejected"]))).orderBy(desc(s.profileChangeRequests.decidedAt)).limit(30),
  ]);
  const was = (key: string, g: typeof s.guardians.$inferSelect, st: typeof s.students.$inferSelect, h: Record<string, string>) => {
    const [part, field] = key.split(".");
    const v = part === "guardian" ? (g as Record<string, unknown>)[field] : part === "student" ? (st as Record<string, unknown>)[field] : h[field];
    return v ? String(v) : "blank";
  };
  return (
    <div className="space-y-6">
      <div><Link href="/students" className="text-sm text-stone-500">{t("← Students")}</Link>
        <h1 className="h1">{t("Details change requests")}</h1>
        <p className="muted">{t("Parents asking to correct their contact details or their child's. Approving makes the change; turning down tells the parent why.")}</p></div>
      {!pending.length && <div className="card muted">{t("Nothing is waiting.")}</div>}
      {pending.map(({ r, st, g }) => {
        const h = openHealth(st.health);
        const asked = openHealth(r.changes.health);
        const keys = [...Object.keys(r.changes.guardian ?? {}).map((k) => `guardian.${k}`), ...Object.keys(r.changes.student ?? {}).map((k) => `student.${k}`), ...Object.keys(asked).map((k) => `health.${k}`)];
        const now = (k: string) => { const [p, f] = k.split("."); return String(p === "health" ? asked[f] : ((r.changes as Record<string, Record<string, string>>)[p] ?? {})[f]); };
        return (
          <section key={r.id} className="card space-y-3">
            <h2 className="font-semibold"><Link className="underline" href={`/students/${st.id}`}>{st.firstName} {st.lastName}</Link> <span className="text-sm font-normal text-stone-500">{fill(t("asked by %s (%s) on %s"), r.requestedByName, g.relationship, r.createdAt.toLocaleDateString(loc, { timeZone: "Africa/Kampala" }))}</span></h2>
            <table className="table text-sm"><thead><tr><th>{t("What")}</th><th>{t("School has")}</th><th>{t("Parent says")}</th></tr></thead>
              <tbody>{keys.map((k) => <tr key={k}><td>{(CHANGE_LABEL[k] ?? k).replace(/^Your /, "Parent's ")}</td><td className="text-stone-500">{was(k, g, st, h)}</td><td className="font-medium">{now(k)}</td></tr>)}</tbody></table>
            {r.note && <p className="text-sm"><span className="text-stone-500">{t("Note:")}</span> {r.note}</p>}
            <DecideForm id={r.id} />
          </section>
        );
      })}
      {recent.length > 0 && (
        <details className="card"><summary className="cursor-pointer font-medium">{t("Answered lately")}</summary>
          <ul className="mt-3 space-y-2 text-sm">{recent.map(({ r, st }) => (
            <li key={r.id}>{st.firstName} {st.lastName}: {r.status === "approved" ? "changed" : `turned down (${r.reason})`} · {describeChanges(r.changes, openHealth(r.changes.health)).map((c) => c.label).join(", ")}</li>
          ))}</ul>
        </details>
      )}
    </div>
  );
}
