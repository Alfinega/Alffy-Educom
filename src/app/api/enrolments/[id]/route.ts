// GET /api/enrolments/[id] — tabbed record (institution-scoped).
// PATCH /api/enrolments/[id] — wizard updates + status moves + consents.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requestMeta, writeAudit } from "@/lib/audit";
import { guard, jsonError } from "@/lib/api-guard";
import {
  canGiveConsent,
  canManageEnrolments,
  canTransitionEnrolment,
  isValidEnrolmentStatus,
  type EnrolmentStatus,
} from "@/lib/enrolment";

async function scoped(id: string, actorInstitution: string | null, privileged: boolean) {
  const item = await db.enrolment.findUnique({
    where: { id },
    include: {
      class: true,
      guardianLinks: { include: { guardian: true } },
    },
  });
  if (!item) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (!privileged && item.institutionId !== actorInstitution) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { item };
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const { id } = await params;
  const privileged =
    g.session.user.role === "system_master" ||
    g.session.user.role === "system_admin";
  // Students may only read their own record.
  if (g.session.user.role === "student") {
    const mine = await db.enrolment.findUnique({ where: { id } });
    if (!mine || mine.studentId !== g.session.user.id) {
      return jsonError("Forbidden", 403);
    }
  }
  const r = await scoped(id, g.session.user.institutionId, privileged);
  if ("error" in r) return r.error;
  return NextResponse.json({ item: r.item });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const { id } = await params;
  const privileged =
    g.session.user.role === "system_master" ||
    g.session.user.role === "system_admin";
  const existing = await db.enrolment.findUnique({ where: { id } });
  if (!existing) return jsonError("Not found", 404);
  if (!privileged && existing.institutionId !== g.session.user.institutionId) {
    return jsonError("Forbidden", 403);
  }
  const isOwner =
    g.session.user.role === "student" && existing.studentId === g.session.user.id;
  const isManager = canManageEnrolments(g.session.user.role) || privileged;
  if (!isOwner && !isManager) return jsonError("Forbidden", 403);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Invalid JSON");

  const data: Record<string, unknown> = {};
  // Wizard fields (owner may edit while DRAFT; managers any time pre-graduation).
  const editable =
    isManager || (isOwner && existing.status === "DRAFT");
  if (editable) {
    for (const k of [
      "classId",
      "academicYearId",
      "photoUrl",
      "admissionType",
      "previousSchool",
      "health",
      "logistics",
      "documents",
    ]) {
      if (body[k] !== undefined) data[k] = body[k];
    }
    if (typeof body.admissionDate === "string") {
      data.admissionDate = new Date(body.admissionDate as string);
    }
    if (typeof body.studentId === "string" && isManager) {
      data.studentId = body.studentId;
    }
    // Guardian links: [{ name, relationship, phone?, email?, isPrimaryFeePayer? }]
    if (Array.isArray(body.guardians) && isManager) {
      const list = body.guardians as Record<string, unknown>[];
      // Replace links atomically: create guardians then relink.
      const created = [];
      for (const raw of list.slice(0, 6)) {
        const name = typeof raw.name === "string" ? raw.name.trim() : "";
        if (!name) continue;
        const gd = await db.guardian.create({
          data: {
            institutionId: existing.institutionId,
            name,
            relationship:
              typeof raw.relationship === "string" ? raw.relationship : "guardian",
            phone: typeof raw.phone === "string" ? raw.phone : null,
            email: typeof raw.email === "string" ? raw.email : null,
            isPrimaryFeePayer: raw.isPrimaryFeePayer === true,
          },
        });
        created.push(gd);
      }
      await db.enrolmentGuardian.deleteMany({ where: { enrolmentId: id } });
      if (created.length > 0) {
        await db.enrolmentGuardian.createMany({
          data: created.map((gd) => ({ enrolmentId: id, guardianId: gd.id })),
        });
      }
    }
  }

  // Consents (owner or manager). Reaching CONSENT_GIVEN requires all three.
  const consentPatch = {
    consentEnrolment:
      body.consentEnrolment === undefined
        ? existing.consentEnrolment
        : body.consentEnrolment === true,
    consentPrivacy:
      body.consentPrivacy === undefined
        ? existing.consentPrivacy
        : body.consentPrivacy === true,
    consentMedia:
      body.consentMedia === undefined
        ? existing.consentMedia
        : body.consentMedia === true,
  };
  const consentTouched =
    body.consentEnrolment !== undefined ||
    body.consentPrivacy !== undefined ||
    body.consentMedia !== undefined;
  if (consentTouched && !editable && !isOwner) {
    return jsonError("Forbidden", 403);
  }
  if (consentTouched) {
    Object.assign(data, consentPatch);
  }

  // Status move.
  let statusTo: EnrolmentStatus | null = null;
  if (typeof body.status === "string") {
    if (!isValidEnrolmentStatus(body.status)) return jsonError("Bad status", 400);
    statusTo = body.status;
    if (!canTransitionEnrolment(existing.status as EnrolmentStatus, statusTo)) {
      return jsonError(
        `Cannot move enrolment from ${existing.status} to ${statusTo}`,
        422
      );
    }
    // DRAFT → CONSENT_GIVEN requires the triple consent.
    if (existing.status === "DRAFT" && statusTo === "CONSENT_GIVEN") {
      const effective = {
        consentEnrolment: (data.consentEnrolment as boolean) ?? existing.consentEnrolment ?? false,
        consentPrivacy: (data.consentPrivacy as boolean) ?? existing.consentPrivacy ?? false,
        consentMedia: (data.consentMedia as boolean) ?? existing.consentMedia ?? false,
      };
      if (!canGiveConsent(effective)) {
        return jsonError(
          "All three consents (enrolment, privacy, media) are required",
          422
        );
      }
    }
    // Only managers move beyond CONSENT_GIVEN.
    if (statusTo !== "CONSENT_GIVEN" && statusTo !== "WITHDRAWN" && !isManager) {
      return jsonError("Forbidden", 403);
    }
    data.status = statusTo;
  }

  if (Object.keys(data).length === 0) return jsonError("Nothing to update", 400);
  const updated = await db.enrolment.update({ where: { id }, data: data as never });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: g.session.user.id,
    action: statusTo ? "enrolment.status" : "enrolment.consent",
    targetType: "enrolment",
    targetId: id,
    ...meta,
    metadata: statusTo
      ? { from: existing.status, to: statusTo }
      : { consent: consentPatch },
  });
  return NextResponse.json({ item: updated });
}
