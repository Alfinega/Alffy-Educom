import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import { db, schema as s } from "@/db";
import { Forbidden, type Ctx } from "./auth";
import { audit } from "./audit";
import { attendanceSchema } from "./validation";
import { activeYear, primaryContacts, roster, todayUG, visibleStreamIds } from "./queries";
import { schoolDay } from "./timetable";
import { send } from "./messaging";
import { UserError } from "./errors";
import { onAttendanceAlerts } from "./notify-events";

/** Marks a register for one class and day. Shared by the Attendance screen and the developer API. */
export async function recordAttendance(ctx: Ctx, v: z.infer<typeof attendanceSchema>) {
    const visible = await visibleStreamIds(ctx);
    if (visible && !visible.includes(v.streamId)) throw new Forbidden("You can only take attendance for classes you teach.");
    if (v.date > todayUG()) throw new UserError("You can't mark attendance for a future date.");
    if (!schoolDay(v.date)) throw new UserError("That date is a weekend.");
    const year = await activeYear(ctx.school.id);
    if (!year || v.date < year.startsOn || v.date > year.endsOn) throw new UserError("That date is outside the active academic year.");
    const enrolled = new Set((await roster(v.streamId, year.id)).map((r) => r.id));
    const rows = v.rows.filter((r) => enrolled.has(r.studentId));
    const before = new Map((await db.select().from(s.attendance).where(and(eq(s.attendance.date, v.date), inArray(s.attendance.studentId, rows.map((r) => r.studentId))))).map((a) => [a.studentId, a.status]));

    await db.transaction(async (tx) => {
      for (const r of rows) {
        await tx.insert(s.attendance).values({ schoolId: ctx.school.id, streamId: v.streamId, studentId: r.studentId, date: v.date, status: r.status, note: r.note, markedBy: ctx.user.id })
          .onConflictDoUpdate({ target: [s.attendance.studentId, s.attendance.date], set: { status: r.status, note: r.note ?? null, markedBy: ctx.user.id, updatedAt: new Date(), streamId: v.streamId } });
      }
    });
    await audit(ctx, "attendance.mark", "stream", v.streamId, { date: v.date, count: rows.length });

    // Instant alert to the primary fee payer when a child is newly marked absent (or late, if the school wants that).
    const cfg = ctx.school.settings.attendance ?? { alertParentsOnAbsence: true, alertOnLate: false };
    const alertable = rows.filter((r) => before.get(r.studentId) !== r.status && (r.status === "absent" ? cfg.alertParentsOnAbsence : r.status === "late" && cfg.alertOnLate));
    let alertNote = "";
    if (alertable.length && v.date === todayUG()) {
      const names = new Map((await db.select({ id: s.students.id, n: s.students.firstName }).from(s.students).where(inArray(s.students.id, alertable.map((r) => r.studentId)))).map((x) => [x.id, x.n]));
      const contacts = await primaryContacts(alertable.map((r) => r.studentId));
      const msgs = alertable.flatMap((r) => {
        const c = contacts.get(r.studentId);
        return c ? [{ channel: "sms" as const, to: c.phone, kind: "absence_alert", body: `${ctx.school.name}: ${names.get(r.studentId)} was marked ${r.status} today (${v.date}). Please contact the school if this is unexpected.` }] : [];
      });
      try {
        const res = await send(ctx.school.id, msgs);
        alertNote = ` ${res.sent} parent alert${res.sent === 1 ? "" : "s"} sent.`;
      } catch (e) {
        alertNote = ` Parent alerts were not sent: ${(e as Error).message}`;
      }
      await onAttendanceAlerts(ctx, alertable);
    }
  return { count: rows.length, alertNote };
}
