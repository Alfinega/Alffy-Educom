// GET /api/courses — catalog browse (PUBLISHED visible to every signed-in
// user; DRAFT/ARCHIVED only to staff). POST — create (staff lane).
// GET /api/programs — program list. POST — create program (staff lane).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError, scopeInstitution } from "@/lib/api-guard";
import { canManageCourses, isValidCourseStatus } from "@/lib/catalog";

export async function GET(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const url = new URL(req.url);
  const { institutionId, error } = scopeInstitution(g.session.user, url);
  if (error) return error;
  const staff = canManageCourses(g.session.user.role);
  const status = url.searchParams.get("status");
  const programId = url.searchParams.get("programId");
  const q = url.searchParams.get("q")?.trim();
  const where: Record<string, unknown> = {};
  if (institutionId) where.institutionId = institutionId;
  if (status) {
    if (!isValidCourseStatus(status)) return jsonError("Bad status", 400);
    if (!staff && status !== "PUBLISHED") return jsonError("Forbidden", 403);
    where.status = status;
  } else if (!staff) {
    where.status = "PUBLISHED";
  }
  if (programId) where.programId = programId;
  if (q) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { code: { contains: q, mode: "insensitive" } },
    ];
  }
  const items = await db.course.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      program: { select: { id: true, name: true, slug: true } },
      _count: { select: { enrolments: true, modules: true } },
    },
  });
  return NextResponse.json({ items });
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
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!title || !code) return jsonError("title and code are required");
  let item;
  try {
    item = await db.course.create({
      data: {
        institutionId,
        programId: typeof body.programId === "string" ? body.programId : null,
        curriculumId:
          typeof body.curriculumId === "string" ? body.curriculumId : null,
        code,
        title,
        description:
          typeof body.description === "string" ? body.description : null,
        level: typeof body.level === "string" ? body.level : null,
        credits:
          typeof body.credits === "number"
            ? Math.max(0, Math.floor(body.credits))
            : 0,
        capacity:
          typeof body.capacity === "number"
            ? Math.max(1, Math.floor(body.capacity))
            : null,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Unique constraint") || msg.includes("unique")) {
      return jsonError("Course code already exists in this institution", 409);
    }
    throw e;
  }
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "course.create",
    targetType: "course",
    targetId: item.id,
    ...meta,
    metadata: { institutionId, code, title },
  });
  return NextResponse.json({ item }, { status: 201 });
}
