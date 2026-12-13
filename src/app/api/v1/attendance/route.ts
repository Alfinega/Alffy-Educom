import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { ApiError, api, jsonBody, uuidParam } from "@/lib/api/http";
import { recordAttendance } from "@/lib/attendance-service";
import { visibleStreamIds } from "@/lib/queries";

/** GET /api/v1/attendance?date=YYYY-MM-DD&classId= */
export const GET = api("attendance:read", async (_req, { ctx, url }) => {
  const q = url.searchParams;
  const date = q.get("date");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(422, "invalid_request", "date is required, as YYYY-MM-DD.");
  const where: SQL[] = [eq(s.attendance.schoolId, ctx.school.id), eq(s.attendance.date, date)];
  const classId = uuidParam(q.get("classId"), "classId");
  if (classId) where.push(eq(s.attendance.streamId, classId));
  const visible = await visibleStreamIds(ctx);
  if (visible) where.push(inArray(s.attendance.streamId, visible.length ? visible : ["00000000-0000-0000-0000-000000000000"]));
  const rows = await db.select().from(s.attendance).where(and(...where)).orderBy(asc(s.attendance.streamId));
  return { data: rows.map((r) => ({ studentId: r.studentId, classId: r.streamId, date: r.date, status: r.status, note: r.note, updatedAt: r.updatedAt })) };
});

const markBody = z.object({
  classId: z.uuid(),
  date: z.iso.date(),
  records: z.array(z.object({ studentId: z.uuid(), status: z.enum(["present", "late", "absent", "excused"]), note: z.string().max(200).optional() })).min(1).max(200),
});

/** POST /api/v1/attendance — mark a register. Same rules as the Attendance screen, including parent absence alerts. */
export const POST = api("attendance:write", async (req, { ctx }) => {
  const v = markBody.parse(await jsonBody(req));
  const { count } = await recordAttendance(ctx, { streamId: v.classId, date: v.date, rows: v.records.map((r) => ({ ...r, note: r.note || undefined })) });
  return { data: { classId: v.classId, date: v.date, saved: count, skipped: v.records.length - count } };
});
