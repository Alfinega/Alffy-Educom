"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm, Forbidden } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { nest } from "@/lib/form";
import { attendanceSchema } from "@/lib/validation";
import { activeYear, primaryContacts, roster, todayUG, visibleStreamIds } from "@/lib/queries";
import { schoolDay } from "@/lib/timetable";
import { send } from "@/lib/messaging";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";

export async function saveAttendance(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("attendance.mark");
    const raw = nest(fd) as { rows?: Record<string, unknown> } & Record<string, unknown>;
    const v = attendanceSchema.parse({ ...raw, rows: Object.values(raw.rows ?? {}) });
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
    }
    revalidatePath("/attendance");
    return `Attendance saved for ${rows.length} students.${alertNote}`;
  });
}
