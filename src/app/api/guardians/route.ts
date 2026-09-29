// GET /api/guardians — directory scoped to the caller's institution.
// POST /api/guardians — add a guardian (staff lane).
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
  const q = url.searchParams.get("q")?.trim();
  if (q) where.name = { contains: q, mode: "insensitive" };
  const items = await db.guardian.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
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
  const item = await db.guardian.create({
    data: {
      institutionId,
      name,
      relationship:
        typeof body.relationship === "string" ? body.relationship : "guardian",
      phone: typeof body.phone === "string" ? body.phone : null,
      email: typeof body.email === "string" ? body.email : null,
      address: typeof body.address === "string" ? body.address : null,
      isPrimaryFeePayer: body.isPrimaryFeePayer === true,
    },
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "enrolment.create",
    targetType: "guardian",
    targetId: item.id,
    ...meta,
    metadata: { institutionId, name },
  });
  return NextResponse.json({ item }, { status: 201 });
}
