// PATCH /api/programs/[id] — edit + publish/archive (staff lane, scoped).
// DELETE /api/programs/[id] — delete only while DRAFT with no courses.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError } from "@/lib/api-guard";
import {
  canManageCourses,
  canTransitionCourse,
  isValidCourseStatus,
  slugify,
  type CourseStatus,
} from "@/lib/catalog";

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
  const existing = await db.program.findUnique({ where: { id } });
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
  if (typeof body.name === "string" && body.name.trim()) {
    data.name = body.name.trim();
    if (typeof body.slug !== "string") data.slug = slugify(body.name);
  }
  if (typeof body.slug === "string" && body.slug.trim()) {
    data.slug = slugify(body.slug);
  }
  for (const k of ["stage", "description", "curriculumId"]) {
    if (body[k] !== undefined) data[k] = body[k];
  }
  if (typeof body.durationWeeks === "number" || body.durationWeeks === null) {
    data.durationWeeks =
      body.durationWeeks === null
        ? null
        : Math.max(1, Math.floor(body.durationWeeks as number));
  }
  let statusTo: CourseStatus | null = null;
  if (typeof body.status === "string") {
    if (!isValidCourseStatus(body.status)) return jsonError("Bad status", 400);
    statusTo = body.status;
    if (!canTransitionCourse(existing.status as CourseStatus, statusTo)) {
      return jsonError(
        `Cannot move program from ${existing.status} to ${statusTo}`,
        422
      );
    }
    data.status = statusTo;
  }
  if (Object.keys(data).length === 0) return jsonError("Nothing to update", 400);
  try {
    const updated = await db.program.update({ where: { id }, data: data as never });
    const meta = requestMeta(req.headers);
    await writeAudit({
      actorId: g.session.user.id,
      action: "course.status",
      targetType: "program",
      targetId: id,
      ...meta,
      metadata: statusTo ? { from: existing.status, to: statusTo } : { edit: true },
    });
    return NextResponse.json({ item: updated });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Unique constraint") || msg.includes("unique")) {
      return jsonError("Program slug already exists in this institution", 409);
    }
    throw e;
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  if (!canManageCourses(g.session.user.role)) {
    return jsonError("Forbidden", 403);
  }
  const { id } = await params;
  const existing = await db.program.findUnique({
    where: { id },
    include: { _count: { select: { courses: true } } },
  });
  if (!existing) return jsonError("Not found", 404);
  const privileged =
    g.session.user.role === "system_master" ||
    g.session.user.role === "system_admin";
  if (!privileged && existing.institutionId !== g.session.user.institutionId) {
    return jsonError("Forbidden", 403);
  }
  if (existing.status !== "DRAFT" || existing._count.courses > 0) {
    return jsonError("Only empty DRAFT programs can be deleted", 422);
  }
  await db.program.delete({ where: { id } });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "course.status",
    targetType: "program",
    targetId: id,
    ...meta,
    metadata: { deleted: true },
  });
  return NextResponse.json({ ok: true });
}
