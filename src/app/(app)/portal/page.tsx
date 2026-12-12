import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, gte, inArray, lte, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, currentTerm, streamsOf, streamLabel, todayUG } from "@/lib/queries";
import { attendancePct, type Mark } from "@/lib/attendance";
import { defaultTimetable, periodTime, schoolDay } from "@/lib/timetable";
import { paidByInvoice } from "@/lib/fees";
import { formatUGX } from "@/lib/money";

export const metadata: Metadata = { title: "Portal" };

export default async function Portal() {
  const ctx = await requirePage("portal");
  // Relational scope: a parent sees only children linked to their account; a student sees only themself.
  const kids = await db.selectDistinct({ st: s.students }).from(s.students)
    .leftJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .leftJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), or(eq(s.guardians.userId, ctx.user.id), eq(s.students.userId, ctx.user.id))));
  const [year, term, streams] = await Promise.all([activeYear(ctx.school.id), currentTerm(ctx.school.id), streamsOf(ctx.school.id)]);
  const isStudent = ctx.roles.has("student") && !ctx.roles.has("parent");
  const today = todayUG();
  const weekday = schoolDay(today);
  const cfg = ctx.school.settings.timetable ?? defaultTimetable;
  const subjects = new Map((await db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id))).map((x) => [x.id, x.name]));
  const news = await db.select().from(s.announcements)
    .where(and(eq(s.announcements.schoolId, ctx.school.id), inArray(s.announcements.audience, ["all", isStudent ? "students" : "parents"])))
    .orderBy(desc(s.announcements.createdAt)).limit(3);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="h1">{isStudent ? "My school" : "My children"}</h1><p className="muted">{term ? `${term.name}, ${term.year}` : ""}</p></div>
        <Link href="/safeguarding" className="btn-secondary btn-sm">Report a concern</Link></div>
      {news.length > 0 && (
        <div className="card space-y-2">
          <div className="flex justify-between"><h2 className="font-semibold">Latest from school</h2><Link href="/announcements" className="text-sm text-brand-700">All announcements</Link></div>
          {news.map((n) => <div key={n.id} className="text-sm"><span className="font-medium">{n.title}</span> <span className="text-stone-500">· {n.body.slice(0, 140)}</span></div>)}
        </div>
      )}
      {!kids.length && <div className="card muted">No children are linked to your account yet. Ask the school office to link you.</div>}
      <div className="grid gap-4 md:grid-cols-2">
        {await Promise.all(kids.map(async ({ st }) => {
          const enrol = year ? await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, year.id)) }) : undefined;
          const stream = streams.find((x) => x.id === enrol?.streamId);
          const inv = term ? await db.query.invoices.findFirst({ where: and(eq(s.invoices.studentId, st.id), eq(s.invoices.termId, term.id)) }) : undefined;
          const paid = inv ? (await paidByInvoice([inv.id])).get(inv.id) ?? 0 : 0;
          const marks = term ? await db.select().from(s.attendance).where(and(eq(s.attendance.studentId, st.id), gte(s.attendance.date, term.startsOn), lte(s.attendance.date, term.endsOn))).orderBy(desc(s.attendance.date)) : [];
          const pct = attendancePct(marks.map((m) => m.status as Mark));
          const last = marks[0];
          const lessons = term && enrol && weekday ? await db.select().from(s.timetableSlots).where(and(eq(s.timetableSlots.termId, term.id), eq(s.timetableSlots.streamId, enrol.streamId), eq(s.timetableSlots.day, weekday))) : [];
          return (
            <div key={st.id} className="card space-y-3">
              <div>
                <div className="text-lg font-semibold">{st.firstName} {st.lastName}</div>
                <div className="muted">{stream ? streamLabel(stream) : "Not enrolled this year"} · {st.studentNo}</div>
              </div>
              <div className="rounded-lg bg-stone-50 p-3 text-sm">
                <div className="flex justify-between"><span>Attendance this term</span><span className="font-semibold">{pct == null ? "No records" : `${pct}%`}</span></div>
                {last && <div className="mt-1 text-xs text-stone-500">Last marked {last.date}: <span className={last.status === "absent" ? "font-medium text-red-600" : ""}>{last.status}</span></div>}
                {marks.filter((m) => m.status === "absent").length > 0 && <div className="text-xs text-stone-500">Days absent: {marks.filter((m) => m.status === "absent").map((m) => m.date).slice(0, 6).join(", ")}</div>}
              </div>
              {lessons.length > 0 && (
                <div className="rounded-lg bg-stone-50 p-3 text-sm">
                  <div className="mb-1">Today&apos;s lessons</div>
                  {lessons.sort((a, b) => a.period - b.period).map((l) => <div key={l.id} className="text-xs"><span className="text-stone-500">{periodTime(l.period, cfg)}</span> {subjects.get(l.subjectId)}{l.room ? ` · ${l.room}` : ""}</div>)}
                </div>
              )}
              {inv && (
                <div className="rounded-lg bg-stone-50 p-3 text-sm">
                  <div className="flex justify-between"><span>School fees</span><span className="badge">{inv.status}</span></div>
                  <div className="mt-1 text-xl font-semibold">{formatUGX(inv.amount - inv.discount - paid)} <span className="text-sm font-normal text-stone-500">to pay</span></div>
                  <div className="text-xs text-stone-500">Pay by MTN MoMo or Airtel Money with invoice {inv.number}.</div>
                </div>
              )}
              {term && <Link className="btn-secondary" href={`/reports/${st.id}?term=${term.id}`}>View report card</Link>}
            </div>
          );
        }))}
      </div>
    </div>
  );
}
