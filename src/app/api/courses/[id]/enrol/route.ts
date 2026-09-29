// POST /api/courses/[id]/enrol — student self-enrol into a PUBLISHED course
// (capacity + duplicate guarded). PATCH — staff marks COMPLETED/WITHDRAWN.
// DELETE — student withdraws (ENROLLED → WITHDRAWN).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError } from "@/lib/api-guard";
import { canEnrolInCourse, canManageCourses } from "@/lib/catalog";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  if (!canEnrolInCourse(g.session.user.role)) {
    return jsonError("Forbidden", 403);
  }
  const { id } = await params;
  const course = await db.course.findUnique({
    where: { id },
    include: { _count: { select: { enrolments: true } } },
  });
  if (!course) return jsonError("Not found", 404);
  const privileged =
    g.session.user.role === "system_master" ||
    g.session.user.role === "system_admin";
  if (!privileged && course.institutionId !== g.session.user.institutionId) {
    return jsonError("Forbidden", 403);
  }
  if (course.status !== "PUBLISHED") {
    return jsonError("Course is not open for enrolment", 422);
  }
  // Target: self, unless staff enrols a named student.
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const targetId =
    canManageCourses(g.session.user.role) &&
    typeof body.studentId === "string" &&
    body.studentId
      ? (body.studentId as string)
      : g.session.user.id;
  const dupe = await db.courseEnrolment.findUnique({
    where: { courseId_studentId: { courseId: id, studentId: targetId } },
  });
  if (dupe) return jsonError("Already enrolled", 409);
  if (
    course.capacity !== null &&
    course._count.enrolments >= course.capacity
  ) {
    return jsonError("Course is full", 422);
  }
  const item = await db.courseEnrolment.create({
    data: { courseId: id, studentId: targetId },
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "course.enrol",
    targetType: "course",
    targetId: id,
    ...meta,
    metadata: { studentId: targetId },
  });
  return NextResponse.json({ item }, { status: 201 });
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
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  const status = typeof body?.status === "string" ? body.status : "";
  if (!studentId || (status !== "COMPLETED" && status !== "WITHDRAWN")) {
    return jsonError("studentId + COMPLETED|WITHDRAWN required", 400);
  }
  const existing = await db.courseEnrolment.findUnique({
    where: { courseId_studentId: { courseId: id, studentId } },
    include: { course: { select: { institutionId: true } } },
  });
  if (!existing) return jsonError("Not found", 404);
  const privileged =
    g.session.user.role === "system_master" ||
    g.session.user.role === "system_admin";
  if (
    !privileged &&
    existing.course.institutionId !== g.session.user.institutionId
  ) {
    return jsonError("Forbidden", 403);
  }
  if (existing.status !== "ENROLLED") {
    return jsonError(`Already ${existing.status}`, 422);
  }
  const updated = await db.courseEnrolment.update({
    where: { courseId_studentId: { courseId: id, studentId } },
    data: {
      status,
      completedAt: status === "COMPLETED" ? new Date() : null,
    },
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "course.status",
    targetType: "course_enrolment",
    targetId: existing.id,
    ...meta,
    metadata: { courseId: id, studentId, to: status },
  });
  return NextResponse.json({ item: updated });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const { id } = await params;
  const existing = await db.courseEnrolment.findUnique({
    where: { courseId_studentId: { courseId: id, studentId: g.session.user.id } },
  });
  if (!existing) return jsonError("Not found", 404);
  if (existing.status !== "ENROLLED") {
    return jsonError(`Already ${existing.status}`, 422);
  }
  const updated = await db.courseEnrolment.update({
    where: { courseId_studentId: { courseId: id, studentId: g.session.user.id } },
    data: { status: "WITHDRAWN" },
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "course.enrol",
    targetType: "course_enrolment",
    targetId: existing.id,
    ...meta,
    metadata: { courseId: id, to: "WITHDRAWN", self: true },
  });
  return NextResponse.json({ item: updated });
}
