import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, currentTerm, roster, streamsOf, streamLabel, todayUG, visibleStreamIds } from "@/lib/queries";
import { attendancePct, tally, type Mark } from "@/lib/attendance";
import { schoolDay } from "@/lib/timetable";
import { AttendanceSheet } from "./sheet";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Attendance") };
}

/** The given day, or the Friday before it if it falls on a weekend. */
function lastSchoolDay(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  while (!schoolDay(d.toISOString().slice(0, 10))) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export default async function Attendance({ searchParams }: PageProps<"/attendance">) {
  const { t } = await getT();
  const ctx = await requirePage("attendance.mark", "students.view");
  const sp = await searchParams;
  const [year, term, all, visible] = await Promise.all([activeYear(ctx.school.id), currentTerm(ctx.school.id), streamsOf(ctx.school.id), visibleStreamIds(ctx)]);
  const streams = visible ? all.filter((x) => visible.includes(x.id)) : all;
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : lastSchoolDay(year && todayUG() > year.endsOn ? year.endsOn : todayUG());
  const streamId = typeof sp.stream === "string" ? sp.stream : streams.find((x) => x.level === "S4")?.id ?? streams[0]?.id ?? "";
  const stream = streams.find((x) => x.id === streamId);

  // School-wide snapshot for the chosen day.
  const day = await db.select({ status: s.attendance.status }).from(s.attendance).where(and(eq(s.attendance.schoolId, ctx.school.id), eq(s.attendance.date, date)));
  const tl = tally(day.map((d) => d.status as Mark));

  let body: React.ReactNode = <div className="card muted">{t("Choose a class.")}</div>;
  if (!year) body = <div className="card muted">{t("There is no active academic year.")}</div>;
  else if (!schoolDay(date)) body = <div className="card muted">{date}{" "}{t("is a weekend. Pick a school day.")}</div>;
  else if (stream) {
    const kids = await roster(stream.id, year.id);
    const ids = kids.map((k) => k.id).concat("00000000-0000-0000-0000-000000000000");
    const [today, termMarks] = await Promise.all([
      db.select().from(s.attendance).where(and(eq(s.attendance.date, date), inArray(s.attendance.studentId, ids))),
      term ? db.select({ studentId: s.attendance.studentId, status: s.attendance.status }).from(s.attendance)
        .where(and(inArray(s.attendance.studentId, ids), gte(s.attendance.date, term.startsOn), lte(s.attendance.date, term.endsOn))) : [],
    ]);
    const byStudent = new Map(today.map((a) => [a.studentId, a]));
    const canMark = ctx.perms.has("attendance.mark") && date <= todayUG();
    body = (
      <AttendanceSheet key={`${stream.id}${date}`} streamId={stream.id} date={date} readOnly={!canMark}
        rows={kids.map((k) => ({
          studentId: k.id, name: `${k.lastName}, ${k.firstName}`, studentNo: k.studentNo,
          status: byStudent.get(k.id)?.status ?? null, note: byStudent.get(k.id)?.note ?? null,
          pct: attendancePct(termMarks.filter((m) => m.studentId === k.id).map((m) => m.status as Mark)),
        }))} />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h1">{t("Attendance")}</h1><p className="muted">{t("Parents of absent children get an SMS straight away (Settings → Attendance).")}</p></div>
        <Link href={`/attendance/qr${streamId ? `?stream=${streamId}` : ""}`} className="btn-secondary">{t("QR register")}</Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {(["present", "late", "absent", "excused"] as const).map((k) => (
          <div key={k} className="card"><div className="text-xs uppercase text-stone-500">{t(k)} · {date}</div><div className="text-2xl font-semibold">{tl[k]}</div></div>
        ))}
      </div>
      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label">{t("Class")}</label>
          <select name="stream" defaultValue={streamId} className="input w-auto">
            {streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}
          </select></div>
        <div><label className="label">{t("Date")}</label><input type="date" name="date" defaultValue={date} max={todayUG()} className="input w-auto" /></div>
        <button className="btn-secondary">{t("Open register")}</button>
      </form>
      {body}
    </div>
  );
}
