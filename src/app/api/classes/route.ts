// GET /api/classes — class list scoped to the caller's institution.
// POST /api/classes — create a class (staff lane: master/sysadmin/inst-admin/hod).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError, scopeInstitution } from "@/lib/api-guard";
import { canManageEnrolments } from "@/lib/enrolment";

export async function GET(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const url = new URL(req.url);
  const { institutionId, error } = scopeInstitution(g.session.user, url);
  if (error) return error;
  const where: Record<string, unknown> = {};
  if (institutionId) where.institutionId = institutionId;
  const items = await db.schoolClass.findMany({
    where,
    orderBy: { name: "asc" },
    take: 500,
    include: {
      _count: { select: { enrolments: true } },
    },
  });
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  if (!canManageEnrolments(g.session.user.role)) {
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
  if (!name) return jsonError("name is required");
  const item = await db.schoolClass.create({
    data: {
      institutionId,
      name,
      section: typeof body.section === "string" ? body.section : null,
      capacity:
        typeof body.capacity === "number"
          ? Math.max(1, Math.floor(body.capacity))
          : null,
      campusId: typeof body.campusId === "string" ? body.campusId : null,
      levelId: typeof body.levelId === "string" ? body.levelId : null,
      academicYearId:
        typeof body.academicYearId === "string" ? body.academicYearId : null,
    },
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "enrolment.create",
    targetType: "school_class",
    targetId: item.id,
    ...meta,
    metadata: { institutionId, name },
  });
  return NextResponse.json({ item }, { status: 201 });
}
