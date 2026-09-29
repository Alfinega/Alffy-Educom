// GET /api/enrolments — enrolment records scoped to the caller's institution
// (students see their own; teachers see their institution's set — class
// filtering follows in the UI via classId query).
// POST /api/enrolments — open a DRAFT (6-step wizard step 1: basic info).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError, scopeInstitution } from "@/lib/api-guard";
import {
  canApplyForEnrolment,
  generateStudentIdNumber,
  isValidEnrolmentStatus,
} from "@/lib/enrolment";

export async function GET(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const url = new URL(req.url);
  const { institutionId, error } = scopeInstitution(g.session.user, url);
  if (error) return error;
  const where: Record<string, unknown> = {};
  if (institutionId) where.institutionId = institutionId;
  const status = url.searchParams.get("status");
  if (status) {
    if (!isValidEnrolmentStatus(status)) return jsonError("Bad status", 400);
    where.status = status;
  }
  const classId = url.searchParams.get("classId");
  if (classId) where.classId = classId;
  if (g.session.user.role === "student") where.studentId = g.session.user.id;
  const items = await db.enrolment.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      class: { select: { id: true, name: true, section: true } },
      guardianLinks: {
        include: {
          guardian: {
            select: { id: true, name: true, relationship: true },
          },
        },
      },
    },
  });
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  if (!canApplyForEnrolment(g.session.user.role)) {
    return jsonError("Forbidden", 403);
  }
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) return jsonError("Invalid JSON");
  const url = new URL(req.url);
  const { institutionId, error } = scopeInstitution(
    g.session.user,
    url,
    body.institutionId
  );
  if (error) return error;
  if (!institutionId) return jsonError("institutionId is required");
  // Students enrol themselves; staff may open a DRAFT for a named student
  // (studentId optional until the account is linked).
  const studentId =
    g.session.user.role === "student"
      ? g.session.user.id
      : typeof body.studentId === "string"
        ? body.studentId
        : null;
  const year = new Date().getFullYear();
  let studentIdNumber = generateStudentIdNumber(year);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const clash = await db.enrolment.findUnique({
      where: { studentIdNumber },
    });
    if (!clash) break;
    studentIdNumber = generateStudentIdNumber(year);
  }
  const item = await db.enrolment.create({
    data: {
      institutionId,
      studentId,
      studentIdNumber,
      classId: typeof body.classId === "string" ? body.classId : null,
      academicYearId:
        typeof body.academicYearId === "string" ? body.academicYearId : null,
      photoUrl: typeof body.photoUrl === "string" ? body.photoUrl : null,
      admissionDate:
        typeof body.admissionDate === "string"
          ? new Date(body.admissionDate as string)
          : null,
      admissionType:
        typeof body.admissionType === "string" ? body.admissionType : null,
      previousSchool:
        typeof body.previousSchool === "string" ? body.previousSchool : null,
      health: (body.health as object) ?? undefined,
      logistics: (body.logistics as object) ?? undefined,
      documents: (body.documents as object) ?? undefined,
      createdById: g.session.user.id,
    },
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "enrolment.create",
    targetType: "enrolment",
    targetId: item.id,
    ...meta,
    metadata: { institutionId, studentIdNumber },
  });
  return NextResponse.json({ item }, { status: 201 });
}
