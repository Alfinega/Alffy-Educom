// GET /api/courses/[id] — detail with modules + enrolment count.
// PATCH /api/courses/[id] — edit + status moves (staff lane, scoped).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError } from "@/lib/api-guard";
import {
  canManageCourses,
  canTransitionCourse,
  isValidCourseStatus,
  type CourseStatus,
} from "@/lib/catalog";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const { id } = await params;
  const item = await db.course.findUnique({
    where: { id },
    include: {
      program: true,
      modules: { orderBy: { position: "asc" } },
      _count: { select: { enrolments: true } },
    },
  });
  if (!item) return jsonError("Not found", 404);
  const privileged =
    g.session.user.role === "system_master" ||
    g.session.user.role === "system_admin";
  if (!privileged && item.institutionId !== g.session.user.institutionId) {
    return jsonError("Forbidden", 403);
  }
  if (item.status !== "PUBLISHED" && !canManageCourses(g.session.user.role)) {
    return jsonError("Forbidden", 403);
  }
  return NextResponse.json({ item });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  if (!canManageCourses(g.session.user.role)) {
    return jsonError("Forbidden", 403);
  }
  const { id } = await params;
  const existing = await db.course.findUnique({ where: { id } });
  if (!existing) return jsonError("Not found", 404);
  const privileged =
    g.session.user.role === "system_master" ||
    g.session.user.role === "system_admin";
  if (!privileged && existing.institutionId !== g.session.user.institutionId) {
    return jsonError("Forbidden", 403);
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Invalid JSON");
  const data: Record<string, unknown> = {};
  if (typeof body.title === "string" && body.title.trim()) {
    data.title = body.title.trim();
  }
  if (typeof body.description === "string") data.description = body.description;
  if (typeof body.level === "string") data.level = body.level;
  if (typeof body.programId === "string" || body.programId === null) {
    data.programId = body.programId;
  }
  if (typeof body.credits === "number") {
    data.credits = Math.max(0, Math.floor(body.credits));
  }
  if (typeof body.capacity === "number" || body.capacity === null) {
    data.capacity =
      body.capacity === null ? null : Math.max(1, Math.floor(body.capacity as number));
  }
  let statusTo: CourseStatus | null = null;
  if (typeof body.status === "string") {
    if (!isValidCourseStatus(body.status)) return jsonError("Bad status", 400);
    statusTo = body.status;
    if (!canTransitionCourse(existing.status as CourseStatus, statusTo)) {
      return jsonError(
        `Cannot move course from ${existing.status} to ${statusTo}`,
        422
      );
    }
    data.status = statusTo;
  }
  // Modules replace (staff): [{ title, content? }] — re-sequenced by position.
  if (Array.isArray(body.modules)) {
    const list = (body.modules as Record<string, unknown>[]).slice(0, 100);
    await db.courseModule.deleteMany({ where: { courseId: id } });
    const clean = list
      .map((m, i) => ({
        courseId: id,
        title: typeof m.title === "string" ? m.title.trim().slice(0, 200) : "",
        content: typeof m.content === "string" ? m.content.slice(0, 20000) : null,
        position: i,
      }))
      .filter((m) => m.title.length > 0);
    if (clean.length > 0) await db.courseModule.createMany({ data: clean });
  }
  if (Object.keys(data).length === 0 && !Array.isArray(body.modules)) {
    return jsonError("Nothing to update", 400);
  }
  const updated = await db.course.update({
    where: { id },
    data: data as never,
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "course.status",
    targetType: "course",
    targetId: id,
    ...meta,
    metadata: statusTo ? { from: existing.status, to: statusTo } : { edit: true },
  });
  return NextResponse.json({ item: updated });
}
