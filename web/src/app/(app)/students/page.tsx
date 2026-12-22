import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, streamsOf, streamLabel, visibleStreamIds } from "@/lib/queries";

export const metadata: Metadata = { title: "Students" };

export default async function Students({ searchParams }: PageProps<"/students">) {
  const ctx = await requirePage("students.view");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const streamId = typeof sp.stream === "string" ? sp.stream : "";
  const [year, streams, visible] = await Promise.all([activeYear(ctx.school.id), streamsOf(ctx.school.id), visibleStreamIds(ctx)]);

  const where: SQL[] = [eq(s.students.schoolId, ctx.school.id), isNull(s.students.deletedAt)]; // students being erased are hidden (C-EDU-055)
  if (q) where.push(or(ilike(s.students.firstName, `%${q}%`), ilike(s.students.lastName, `%${q}%`), ilike(s.students.studentNo, `%${q}%`))!);
  if (streamId) where.push(eq(s.enrolments.streamId, streamId));
  if (visible) where.push(visible.length ? inArray(s.enrolments.streamId, visible) : eq(s.students.id, "00000000-0000-0000-0000-000000000000"));

  const rows = await db
    .select({ st: s.students, streamId: s.enrolments.streamId })
    .from(s.students)
    .leftJoin(s.enrolments, and(eq(s.enrolments.studentId, s.students.id), year ? eq(s.enrolments.yearId, year.id) : undefined))
    .where(and(...where))
    .orderBy(asc(s.students.lastName))
    .limit(200);
  const label = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const shownStreams = visible ? streams.filter((x) => visible.includes(x.id)) : streams;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="h1">Students</h1>
          <p className="muted">{visible ? "Students in the classes you teach." : `All students, ${year?.name ?? ""} enrolment.`}</p>
        </div>
        {ctx.perms.has("students.private") && <Link href="/students/erasures" className="btn-secondary">Erasures</Link>}
        {ctx.perms.has("students.manage") && <Link href="/students/logins" className="btn-secondary">Student logins</Link>}
        {ctx.perms.has("students.manage") && <Link href="/students/new" className="btn">Enrol a student</Link>}
      </div>
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Search name or student number" className="input max-w-xs" />
        <select name="stream" defaultValue={streamId} className="input w-auto">
          <option value="">All classes</option>
          {shownStreams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}
        </select>
        <button className="btn-secondary">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Student no.</th><th>Name</th><th>Class</th><th>Type</th><th>House</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map(({ st, streamId }) => (
              <tr key={st.id}>
                <td className="font-mono text-xs">{st.studentNo}</td>
                <td><Link className="font-medium text-brand-700 hover:underline" href={`/students/${st.id}`}>{st.lastName}, {st.firstName}</Link></td>
                <td>{streamId ? label.get(streamId) : "–"}</td>
                <td className="capitalize">{st.studentType}</td>
                <td>{st.house ?? "–"}</td>
                <td><span className="badge capitalize">{st.status.replace("_", " ")}</span></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="py-8 text-center text-stone-500">No students found.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
