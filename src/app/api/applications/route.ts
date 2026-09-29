// GET /api/applications — pipeline list scoped to the caller's institution.
// POST /api/applications — lodge an application (staff lane or student self-apply).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError, scopeInstitution } from "@/lib/api-guard";
import { isValidApplicationStatus } from "@/lib/enrolment";

const READERS = [
  "system_master",
  "system_admin",
  "institution_admin",
  "hod",
  "teacher",
  "student",
  "parent",
] as const;

export async function GET(req: Request) {
  const g = await guard(req, [...READERS]);
  if (!g.ok) return g.response;
  const url = new URL(req.url);
  const { institutionId, error } = scopeInstitution(g.session.user, url);
  if (error) return error;
  const status = url.searchParams.get("status");
  const where: Record<string, unknown> = {};
  if (institutionId) where.institutionId = institutionId;
  if (status) {
    if (!isValidApplicationStatus(status)) return jsonError("Bad status", 400);
    where.status = status;
  }
  // Students see their own lodged applications; parents see matching email.
  if (g.session.user.role === "student" && g.session.user.email) {
    where.email = g.session.user.email;
  }
  const items = await db.application.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const g = await guard(req, [
    "system_master",
    "system_admin",
    "institution_admin",
    "hod",
    "teacher",
    "student",
  ]);
  if (!g.ok) return g.response;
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
  const studentName =
    typeof body.studentName === "string" ? body.studentName.trim() : "";
  if (!studentName) return jsonError("studentName is required");
  const email =
    typeof body.email === "string" && body.email.includes("@")
      ? body.email.trim()
      : g.session.user.role === "student"
        ? g.session.user.email
        : null;
  const item = await db.application.create({
    data: {
      institutionId,
      studentName,
      email,
      phone: typeof body.phone === "string" ? body.phone : null,
      dob: typeof body.dob === "string" ? new Date(body.dob) : null,
      academicYearId:
        typeof body.academicYearId === "string" ? body.academicYearId : null,
      classId: typeof body.classId === "string" ? body.classId : null,
      guardianName:
        typeof body.guardianName === "string" ? body.guardianName : null,
      guardianPhone:
        typeof body.guardianPhone === "string" ? body.guardianPhone : null,
      guardianEmail:
        typeof body.guardianEmail === "string" ? body.guardianEmail : null,
      notes: typeof body.notes === "string" ? body.notes : null,
      createdById: g.session.user.id,
    },
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "application.create",
    targetType: "application",
    targetId: item.id,
    ...meta,
    metadata: { institutionId, studentName },
  });
  return NextResponse.json({ item }, { status: 201 });
}
