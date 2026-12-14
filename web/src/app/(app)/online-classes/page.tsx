import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { myEnrolment, teachOptions } from "@/lib/learning";
import { activeYear } from "@/lib/queries";
import { DATA_MODES, kampalaTime, myChildren } from "@/lib/online-classes";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { cancelClass, scheduleClass } from "./actions";

export const metadata: Metadata = { title: "Online classes" };

type Row = typeof s.onlineClasses.$inferSelect;

const STATUS: Record<Row["status"], { label: string; cls: string }> = {
  live: { label: "Live now", cls: "bg-red-100 text-red-800" },
  scheduled: { label: "Coming up", cls: "bg-brand-50 text-brand-700" },
  ended: { label: "Ended", cls: "" },
  cancelled: { label: "Cancelled", cls: "bg-stone-100 text-stone-500 line-through" },
};

function List({ rows, names, teacher, extra }: { rows: Row[]; names: { stream(id: string): string; subject(id: string): string; host(id: string): string }; teacher: boolean; extra?: (r: Row) => React.ReactNode }) {
  return (
    <div className="card overflow-x-auto p-0">
      <table className="table">
        <thead><tr><th>When (Kampala)</th><th>Lesson</th><th>Class · subject</th><th>Teacher</th><th>Status</th>{extra && <th>Attendance</th>}<th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="text-xs">{kampalaTime(r.startsAt)}<br /><span className="text-stone-500">{r.minutes} min</span></td>
              <td><Link className="text-brand-700 underline" href={`/online-classes/${r.id}`}>{r.title}</Link></td>
              <td className="text-xs">{names.stream(r.streamId)} · {names.subject(r.subjectId)}</td>
              <td className="text-xs">{names.host(r.hostId)}</td>
              <td><span className={`badge ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span></td>
              {extra && <td className="text-xs">{extra(r)}</td>}
              <td className="text-right">
                {r.status === "live" && <Link href={`/online-classes/${r.id}`} className="btn btn-sm">Join</Link>}
                {teacher && r.status === "scheduled" && (
                  <ActionForm action={cancelClass} className="inline"><input type="hidden" name="id" value={r.id} /><Submit className="btn-secondary btn-sm">Cancel</Submit></ActionForm>
                )}
              </td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={extra ? 7 : 6} className="muted text-center">No online classes yet.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

async function lookups(schoolId: string, hostIds: string[]) {
  const [streams, subjects, hosts] = await Promise.all([
    db.select({ id: s.streams.id, name: s.streams.name, level: s.levels.name }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(eq(s.streams.schoolId, schoolId)),
    db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, schoolId)),
    hostIds.length ? db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, [...new Set(hostIds)])) : Promise.resolve([]),
  ]);
  return {
    stream: (id: string) => { const x = streams.find((y) => y.id === id); return x ? `${x.level} ${x.name}` : "?"; },
    subject: (id: string) => subjects.find((x) => x.id === id)?.name ?? "?",
    host: (id: string) => hosts.find((x) => x.id === id)?.name ?? "Teacher",
  };
}

/** The next full hour, Kampala time, as a datetime-local value. */
function nextHourKampala() {
  return new Date(new Date().getTime() + 4 * 3600_000).toISOString().slice(0, 14) + "00";
}

const recentOrLater = () => gte(s.onlineClasses.startsAt, new Date(Date.now() - 30 * 86_400_000));

export default async function OnlineClasses() {
  const ctx = await requirePage("learning.teach", "learning.study", "portal");
  const intro = (
    <div>
      <h1 className="h1">Online classes</h1>
      <p className="muted">Live lessons with the teacher&apos;s video, sound, screen and whiteboard, plus chat and hands up. The schedule is saved on this device; joining a live lesson needs internet.</p>
    </div>
  );
  const dataNote = (
    <p className="text-xs text-stone-500">Data use while in a lesson: {Object.values(DATA_MODES).map((m) => `${m.label.toLowerCase()} ${m.perHour}`).join(", ")}. You can switch inside the lesson.</p>
  );

  if (ctx.perms.has("learning.teach")) {
    const { pairs } = await teachOptions(ctx);
    const streamIds = [...new Set(pairs.map((p) => p.streamId))];
    const all = streamIds.length ? await db.select().from(s.onlineClasses)
      .where(and(eq(s.onlineClasses.schoolId, ctx.school.id), inArray(s.onlineClasses.streamId, streamIds), recentOrLater()))
      .orderBy(desc(s.onlineClasses.startsAt)).limit(200) : [];
    const rows = all.filter((r) => r.hostId === ctx.user.id || pairs.some((p) => p.streamId === r.streamId && p.subjectId === r.subjectId));
    const names = await lookups(ctx.school.id, rows.map((r) => r.hostId));
    const soon = nextHourKampala();
    const order = (r: Row) => (r.status === "live" ? 0 : r.status === "scheduled" ? 1 : 2);
    rows.sort((a, b) => order(a) - order(b) || (order(a) === 1 ? a.startsAt.getTime() - b.startsAt.getTime() : b.startsAt.getTime() - a.startsAt.getTime()));
    return (
      <div className="space-y-6">
        {intro}
        {pairs.length ? (
          <ActionForm action={scheduleClass} resetOnSuccess className="card space-y-3">
            <h2 className="font-semibold">Schedule an online class</h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2"><label className="label" htmlFor="pair">Class and subject</label>
                <select id="pair" name="pair" className="input" required>{pairs.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
              <div><label className="label" htmlFor="startsAt">Starts (Kampala time)</label><input id="startsAt" name="startsAt" type="datetime-local" defaultValue={soon} className="input" required /><FormFieldError name="startsAt" /></div>
              <div><label className="label" htmlFor="minutes">Length (minutes)</label><input id="minutes" name="minutes" type="number" min={10} max={240} defaultValue={40} className="input" /><FormFieldError name="minutes" /></div>
              <div className="sm:col-span-4"><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" placeholder="e.g. Fractions: adding unlike denominators" required /><FormFieldError name="title" /></div>
              <div className="sm:col-span-4"><label className="label" htmlFor="agenda">What to prepare (optional)</label><textarea id="agenda" name="agenda" className="input min-h-20" placeholder="Pages to read, what to bring" /></div>
            </div>
            <div className="flex flex-wrap gap-2"><Submit>Schedule</Submit><Submit className="btn-secondary" name="now" value="1">Start now</Submit></div>
            <p className="text-xs text-stone-500">Students and parents are told straight away, and again when you open the lesson. You can open it from 15 minutes before the start time, or press Start now to teach straight away (the time above is then ignored).</p>
          </ActionForm>
        ) : <p className="card muted">You have no classes assigned to teach.</p>}
        <List rows={rows} names={names} teacher />
        {dataNote}
      </div>
    );
  }

  // Students see their class; parents see each child's class and how long the child was in each lesson.
  const me = ctx.perms.has("learning.study") ? await myEnrolment(ctx) : null;
  const kids = ctx.roles.has("parent") ? await myChildren(ctx) : [];
  const year = await activeYear(ctx.school.id);
  const kidStreams = kids.length && year ? await db.select({ studentId: s.enrolments.studentId, streamId: s.enrolments.streamId }).from(s.enrolments)
    .where(and(inArray(s.enrolments.studentId, kids.map((k) => k.id)), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"))) : [];
  const streamIds = [...new Set([...(me ? [me.streamId] : []), ...kidStreams.map((k) => k.streamId)])];
  if (!streamIds.length) return <div className="space-y-6">{intro}<p className="card muted">There&apos;s no class linked to your account this year.</p></div>;

  const rows = await db.select().from(s.onlineClasses)
    .where(and(eq(s.onlineClasses.schoolId, ctx.school.id), or(...streamIds.map((id) => eq(s.onlineClasses.streamId, id))), recentOrLater()))
    .orderBy(desc(s.onlineClasses.startsAt)).limit(200);
  const order = (r: Row) => (r.status === "live" ? 0 : r.status === "scheduled" ? 1 : 2);
  rows.sort((a, b) => order(a) - order(b) || (order(a) === 1 ? a.startsAt.getTime() - b.startsAt.getTime() : b.startsAt.getTime() - a.startsAt.getTime()));
  const names = await lookups(ctx.school.id, rows.map((r) => r.hostId));
  const studentIds = [...(me ? [me.student.id] : []), ...kids.map((k) => k.id)];
  const visits = rows.length ? await db.select({ classId: s.onlineClassParticipants.classId, studentId: s.onlineClassParticipants.studentId, secondsIn: s.onlineClassParticipants.secondsIn })
    .from(s.onlineClassParticipants).where(and(inArray(s.onlineClassParticipants.classId, rows.map((r) => r.id)), inArray(s.onlineClassParticipants.studentId, studentIds))) : [];
  const kidName = (id: string) => kids.find((k) => k.id === id)?.name ?? "";
  const extra = (r: Row) => {
    if (r.status !== "ended") return "—";
    const who = studentIds.filter((id) => (me && id === me.student.id ? me.streamId : kidStreams.find((k) => k.studentId === id)?.streamId) === r.streamId);
    return who.map((id) => {
      const secs = visits.filter((v) => v.classId === r.id && v.studentId === id).reduce((t, v) => t + v.secondsIn, 0);
      const label = secs ? `${Math.max(1, Math.round(secs / 60))} of ${r.minutes} min` : "Didn't join";
      return <div key={id}>{kids.length > 1 || !me ? `${kidName(id)}: ` : ""}{label}</div>;
    });
  };
  return (
    <div className="space-y-6">
      {intro}
      {kids.length > 0 && !me && <p className="card text-sm">If your child uses your phone or computer for school, you can join a live lesson for them: open it when it shows <b>Live now</b>. Their time in the lesson counts towards their attendance.</p>}
      <List rows={rows} names={names} teacher={false} extra={extra} />
      {dataNote}
    </div>
  );
}
