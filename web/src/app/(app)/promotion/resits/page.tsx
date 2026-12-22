import type { Metadata } from "next";
import Link from "next/link";
import { aliasedTable, and, asc, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { ActionForm, Submit } from "@/components/action-form";
import { resolveResit } from "../actions";

export const metadata: Metadata = { title: "Carried subjects to resit" };

const TONE = { pending: "bg-amber-100 text-amber-800", passed: "bg-brand-100 text-brand-700", failed: "bg-red-100 text-red-700", waived: "bg-stone-100 text-stone-700" };

/** Carried subjects from promotions (R-EDU-016): the school follows each one up next year and records the outcome. */
export default async function Resits({ searchParams }: PageProps<"/promotion/resits">) {
  const ctx = await requirePage("promotion.run");
  const sp = await searchParams;
  const show = sp.show === "all" ? "all" : "pending";
  const fromYear = aliasedTable(s.academicYears, "from_year");
  const toYear = aliasedTable(s.academicYears, "to_year");
  const rows = await db.select({
    id: s.resits.id, subject: s.resits.subjectName, status: s.resits.status, note: s.resits.note, resolvedAt: s.resits.resolvedAt,
    studentId: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName, studentNo: s.students.studentNo,
    fromYear: fromYear.name, toYear: toYear.name,
  }).from(s.resits)
    .innerJoin(s.students, eq(s.students.id, s.resits.studentId))
    .innerJoin(fromYear, eq(fromYear.id, s.resits.fromYearId))
    .innerJoin(toYear, eq(toYear.id, s.resits.toYearId))
    .where(and(eq(s.resits.schoolId, ctx.school.id), show === "pending" ? eq(s.resits.status, "pending") : undefined))
    .orderBy(desc(toYear.startsOn), asc(s.students.lastName), asc(s.resits.subjectName));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Carried subjects to resit</h1>
        <p className="muted">When a promotion carries failed subjects into the next year, each one is listed here until you record the resit as passed, failed or waived. Every change is logged.</p>
        <p className="mt-2 text-sm">
          {show === "pending" ? <Link href="/promotion/resits?show=all" className="link">Show all, including resolved</Link> : <Link href="/promotion/resits" className="link">Show pending only</Link>}
          {" · "}<Link href="/promotion" className="link">Back to promotion</Link>
        </p>
      </div>
      {rows.length === 0 ? <p className="card muted">{show === "pending" ? "No carried subjects waiting for a resit." : "No carried subjects yet."}</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Student</th><th>Subject</th><th>Carried</th><th>Status</th><th>Record the resit</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium"><Link href={`/students/${r.studentId}`} className="link">{r.firstName} {r.lastName}</Link><div className="text-xs text-stone-500">{r.studentNo}</div></td>
                  <td>{r.subject}</td>
                  <td className="text-xs">{r.fromYear} → {r.toYear}</td>
                  <td><span className={`badge ${TONE[r.status]}`}>{r.status}</span>{r.note && <div className="text-xs text-stone-500">{r.note}</div>}</td>
                  <td>
                    {r.status === "pending" ? (
                      <ActionForm action={resolveResit} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <select name="status" className="input w-auto py-1 text-xs" defaultValue="passed" aria-label="Outcome">
                          <option value="passed">Passed</option><option value="failed">Failed</option><option value="waived">Waived</option>
                        </select>
                        <input name="note" className="input w-40 py-1 text-xs" placeholder="Note (optional)" maxLength={300} aria-label="Note" />
                        <Submit>Save</Submit>
                      </ActionForm>
                    ) : <span className="text-xs text-stone-500">{r.resolvedAt ? r.resolvedAt.toISOString().slice(0, 10) : ""}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
