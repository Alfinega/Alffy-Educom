// GET /api/programs — program list (staff see DRAFT too; others PUBLISHED).
// POST /api/programs — create (staff lane). PATCH /api/programs/[id] merged
// into the single-item route file for symmetry with courses.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError, scopeInstitution } from "@/lib/api-guard";
import { canManageCourses, isValidCourseStatus, slugify } from "@/lib/catalog";

export async function GET(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const url = new URL(req.url);
  const { institutionId, error } = scopeInstitution(g.session.user, url);
  if (error) return error;
  const staff = canManageCourses(g.session.user.role);
  const where: Record<string, unknown> = {};
  if (institutionId) where.institutionId = institutionId;
  if (!staff) where.status = "PUBLISHED";
  const items = await db.program.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { _count: { select: { courses: true } } },
  });
  const curricula = await db.curriculum.findMany({
    orderBy: { code: "asc" },
  });
  return NextResponse.json({ items, curricula });
}

export async function POST(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  if (!canManageCourses(g.session.user.role)) {
    return jsonError("Forbidden", 403);
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Invalid JSON");
  const url = new URL(req.url);
  const { institutionId, error } = scopeInstitution(
    g.session.user,
    url,
    body.institutionId
  );
  if (error) return error;
  if (!institutionId) return jsonError("institutionId is required");
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return jsonError("name is required", 400);
  const slug =
    (typeof body.slug === "string" && body.slug.trim()) || slugify(name);
  try {
    const item = await db.program.create({
      data: {
        institutionId,
        name,
        slug,
        stage: typeof body.stage === "string" ? body.stage : null,
        description: typeof body.description === "string" ? body.description : null,
        durationWeeks:
          typeof body.durationWeeks === "number"
            ? Math.max(1, Math.floor(body.durationWeeks))
            : null,
        curriculumId:
          typeof body.curriculumId === "string" ? body.curriculumId : null,
        status:
          typeof body.status === "string" && isValidCourseStatus(body.status)
            ? body.status
            : "DRAFT",
      },
    });
    const meta = requestMeta(req.headers);
    await writeAudit({
      actorId: g.session.user.id,
      action: "course.create",
      targetType: "program",
      targetId: item.id,
      ...meta,
      metadata: { institutionId, name, slug },
    });
    return NextResponse.json({ item }, { status: 201 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Unique constraint") || msg.includes("unique")) {
      return jsonError("Program slug already exists in this institution", 409);
    }
    throw e;
  }
}
