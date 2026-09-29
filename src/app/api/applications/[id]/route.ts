// GET /api/applications/[id] — single application (institution-scoped).
// PATCH /api/applications/[id] — move the pipeline (staff lane only).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError } from "@/lib/api-guard";
import {
  canTransitionApplication,
  isValidApplicationStatus,
  type ApplicationStatus,
} from "@/lib/enrolment";
import { canManageEnrolments } from "@/lib/enrolment";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const { id } = await params;
  const item = await db.application.findUnique({ where: { id } });
  if (!item) return jsonError("Not found", 404);
  if (
    g.session.user.role !== "system_master" &&
    g.session.user.role !== "system_admin" &&
    item.institutionId !== g.session.user.institutionId
  ) {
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
  if (!canManageEnrolments(g.session.user.role)) {
    return jsonError("Forbidden", 403);
  }
  const { id } = await params;
  const item = await db.application.findUnique({ where: { id } });
  if (!item) return jsonError("Not found", 404);
  if (
    g.session.user.role !== "system_master" &&
    g.session.user.role !== "system_admin" &&
    item.institutionId !== g.session.user.institutionId
  ) {
    return jsonError("Forbidden", 403);
  }
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const to = typeof body?.status === "string" ? body.status : "";
  if (!isValidApplicationStatus(to)) return jsonError("Bad status", 400);
  if (
    !canTransitionApplication(item.status as ApplicationStatus, to)
  ) {
    return jsonError(
      `Cannot move application from ${item.status} to ${to}`,
      422
    );
  }
  const updated = await db.application.update({
    where: { id },
    data: {
      status: to,
      notes:
        typeof body?.notes === "string" ? (body.notes as string) : item.notes,
    },
  });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: "application.status",
    targetType: "application",
    targetId: id,
    ...meta,
    metadata: { from: item.status, to },
  });
  return NextResponse.json({ item: updated });
}
