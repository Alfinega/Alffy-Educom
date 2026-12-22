import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { idParam } from "@/lib/ids";
import { attendedEnough, audienceLabels, heldMinutes, audienceStudents, canStartNow, findClass, kampalaTime, seatFor } from "@/lib/online-classes";
import { realtimeReady } from "@/lib/realtime";
import { ActionForm, Submit } from "@/components/action-form";
import { LiveRefresh } from "../../chat/[id]/live";
import { endClass, markRegister, startClass } from "../actions";
import { Room } from "./room";

export const metadata: Metadata = { title: "Online class" };

export default async function OnlineClass({ params }: PageProps<"/online-classes/[id]">) {
  const ctx = await requirePage("learning.teach", "learning.study", "portal");
  const c = await findClass(ctx, idParam((await params).id));
  if (!c) notFound();
  const seat = await seatFor(ctx, c);
  if (seat.role === "none") notFound();
  const host = seat.role === "host";
  const meeting = c.audience === "staff";
  const noun = meeting ? "meeting" : "lesson";
  const [labels, teacher] = await Promise.all([
    audienceLabels(ctx.school.id, [c.id]),
    db.query.users.findFirst({ where: eq(s.users.id, c.hostId), columns: { name: true } }),
  ]);

  const header = (
    <div className="space-y-1">
      <Link href="/online-classes" className="text-sm text-stone-500">← Online classes</Link>
      <h1 className="h1">{c.title}</h1>
      <p className="muted">{labels.audience(c)} · {labels.subject(c.subjectId)} · {teacher?.name} · {kampalaTime(c.startsAt)}, {c.minutes} min</p>
      {c.agenda && <p className="whitespace-pre-wrap text-sm">{c.agenda}</p>}
    </div>
  );

  if (c.status === "live") {
    return (
      <div className="space-y-3">
        {header}
        {host && (
          <ActionForm action={endClass} className="flex justify-end"><input type="hidden" name="id" value={c.id} /><Submit className="btn-secondary btn-sm">End the {noun} for everyone</Submit></ActionForm>
        )}
        <Room classId={c.id} host={host} videoReady={realtimeReady()} forChild={seat.role === "student" && seat.forChild} meeting={meeting} />
      </div>
    );
  }

  if (c.status === "scheduled") {
    return (
      <div className="space-y-4">
        {header}
        <div className="card space-y-3">
          {host ? (
            canStartNow(c) ? (
              <ActionForm action={startClass} className="space-y-2"><input type="hidden" name="id" value={c.id} />
                <p className="text-sm">{meeting ? "When you start, all staff get a notice and can join straight away." : "When you start, the class and their parents get a notice and can join straight away."}</p>
                <Submit>Start the {noun}</Submit></ActionForm>
            ) : <p className="text-sm">You can start this lesson from 15 minutes before {kampalaTime(c.startsAt)}.</p>
          ) : (
            <>
              <p className="text-sm">The {noun} hasn&apos;t started yet. This page opens it by itself when {meeting ? "the host" : "your teacher"} starts it.</p>
              <LiveRefresh every={15000} />
            </>
          )}
          {!realtimeReady() && <p className="text-xs text-amber-700">Video and sound aren&apos;t set up on this server yet; chat, whiteboard and hands up still work.</p>}
        </div>
      </div>
    );
  }

  if (c.status === "cancelled") return <div className="space-y-4">{header}<p className="card">This lesson was cancelled.</p></div>;

  // Ended: hosts see who came and for how long; students and parents see their own time.
  const visits = await db.select({ userId: s.onlineClassParticipants.userId, studentId: s.onlineClassParticipants.studentId, secondsIn: s.onlineClassParticipants.secondsIn, role: s.onlineClassParticipants.role })
    .from(s.onlineClassParticipants).where(eq(s.onlineClassParticipants.classId, c.id));
  const mins = (secs: number) => (secs ? `${Math.max(1, Math.round(secs / 60))} min` : "Didn't join");
  if (!host) {
    const mineSecs = visits.filter((v) => (seat.role === "student" ? v.studentId === seat.studentId : v.userId === ctx.user.id)).reduce((t, v) => t + v.secondsIn, 0);
    return <div className="space-y-4">{header}<p className="card">This {noun} has ended. Your time in it: <b>{mins(mineSecs)}</b> of {Math.round(heldMinutes(c))} min.</p></div>;
  }
  if (meeting) {
    // A staff meeting: who joined and for how long. There is no student register to mark.
    const ids = [...new Set(visits.map((v) => v.userId))];
    const names = ids.length ? await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, ids)) : [];
    const rows = names.map((n) => ({ name: n.name, secs: visits.filter((v) => v.userId === n.id).reduce((t, v) => t + v.secondsIn, 0) })).sort((a, b) => a.name.localeCompare(b.name));
    return (
      <div className="space-y-4">
        {header}
        <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>Staff member</th><th>Time in the meeting</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}</td><td>{mins(r.secs)}</td></tr>)}{!rows.length && <tr><td colSpan={2} className="muted text-center">Nobody joined.</td></tr>}</tbody></table></div>
      </div>
    );
  }
  const kids = (await audienceStudents(c)).map((k) => k.studentId);
  const students = kids.length ? await db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName }).from(s.students).where(inArray(s.students.id, kids)) : [];
  students.sort((a, b) => a.last.localeCompare(b.last) || a.first.localeCompare(b.first));
  const secsOf = (id: string) => visits.filter((v) => v.studentId === id).reduce((t, v) => t + v.secondsIn, 0);
  const came = students.filter((st) => attendedEnough(secsOf(st.id), c)).length;
  const date = (c.startedAt ?? c.startsAt).toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" });
  const already = kids.length ? (await db.select({ id: s.attendance.studentId }).from(s.attendance).where(and(eq(s.attendance.date, date), inArray(s.attendance.studentId, kids)))).length : 0;
  return (
    <div className="space-y-4">
      {header}
      <div className="card space-y-2">
        <h2 className="font-semibold">Attendance: {came} of {students.length} attended</h2>
        <p className="text-xs text-stone-500">Counted as attended after half of the time the lesson ran ({Math.round(heldMinutes(c))} min), or 20 minutes, whichever is shorter. Time with a parent&apos;s account counts for the child.</p>
        {ctx.perms.has("attendance.mark") && (
          <ActionForm action={markRegister} className="flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={c.id} />
            <Submit className="btn-secondary btn-sm">Mark {date}&apos;s register from this lesson</Submit>
            <span className="text-xs text-stone-500">{already ? `${already} already have a mark that day: those stay, except "absent" becomes "present" for anyone this lesson shows attended.` : "Nobody has a mark for that day yet."}</span>
          </ActionForm>
        )}
      </div>
      <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>Student</th><th>Time in the lesson</th><th /></tr></thead>
        <tbody>{students.map((st) => {
          const secs = secsOf(st.id);
          return <tr key={st.id}><td>{st.last}, {st.first}</td><td>{mins(secs)}</td><td>{attendedEnough(secs, c) ? <span className="badge bg-green-100 text-green-800">Attended</span> : <span className="badge bg-amber-100 text-amber-800">Missed</span>}</td></tr>;
        })}{!students.length && <tr><td colSpan={3} className="muted text-center">Nobody is enrolled in this class.</td></tr>}</tbody></table></div>
    </div>
  );
}
