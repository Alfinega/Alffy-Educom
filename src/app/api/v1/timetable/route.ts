import { and, asc, eq, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { ApiError, api, uuidParam } from "@/lib/api/http";
import { DAYS, defaultTimetable, periodTime } from "@/lib/timetable";

/** GET /api/v1/timetable?termId=&classId= */
export const GET = api("timetable:read", async (_req, { ctx, url }) => {
  const q = url.searchParams;
  const termId = uuidParam(q.get("termId"), "termId");
  if (!termId) throw new ApiError(422, "invalid_request", "termId is required.");
  const where: SQL[] = [eq(s.timetableSlots.schoolId, ctx.school.id), eq(s.timetableSlots.termId, termId)];
  const classId = uuidParam(q.get("classId"), "classId");
  if (classId) where.push(eq(s.timetableSlots.streamId, classId));
  const cfg = ctx.school.settings.timetable ?? defaultTimetable;
  const rows = await db.select({ t: s.timetableSlots, subject: s.subjects.name, teacher: s.users.name }).from(s.timetableSlots)
    .innerJoin(s.subjects, eq(s.subjects.id, s.timetableSlots.subjectId))
    .leftJoin(s.memberships, eq(s.memberships.id, s.timetableSlots.teacherId)).leftJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(...where)).orderBy(asc(s.timetableSlots.day), asc(s.timetableSlots.period));
  return {
    data: rows.map(({ t, subject, teacher }) => ({
      id: t.id, classId: t.streamId, day: t.day, dayName: DAYS[t.day - 1], period: t.period, startsAt: periodTime(t.period, cfg),
      subject: { id: t.subjectId, name: subject }, teacher, room: t.room,
    })),
  };
});
