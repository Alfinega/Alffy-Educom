import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export type AuditAction =
  | "auth.signup"
  | "auth.signin"
  | "auth.signout"
  | "auth.impersonate.start"
  | "auth.impersonate.end"
  | "auth.password-change"
  | "admin.ban"
  | "admin.unban"
  | "admin.set-role"
  | "admin.create-user"
  | "enrolment.create"
  | "enrolment.consent"
  | "enrolment.status"
  | "application.create"
  | "application.status"
  | "course.create"
  | "course.status"
  | "course.enrol";

// Append-only by convention: this module exposes insert + read only.
// No update/delete path exists anywhere in the codebase.
export async function writeAudit(input: {
  actorId?: string | null;
  action: AuditAction;
  targetType?: string;
  targetId?: string;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Prisma.InputJsonValue;
}): Promise<void> {
  await db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      metadata: input.metadata ?? undefined,
    },
  });
}

export function requestMeta(headers: Headers): {
  ip: string | null;
  userAgent: string | null;
} {
  return {
    ip:
      headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      headers.get("x-real-ip"),
    userAgent: headers.get("user-agent"),
  };
}
