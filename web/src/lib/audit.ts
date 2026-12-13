import { headers } from "next/headers";
import { db, schema as s, type Tx } from "@/db";

async function ipOf(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  } catch {
    return null; // outside a request (scripts, tests)
  }
}

export async function audit(
  ctx: { user: { id: string }; school: { id: string } | null; impersonation?: { id: string; by: { id: string } } | null } | null,
  action: string,
  entity: string,
  entityId?: string | null,
  meta: Record<string, unknown> = {},
  tx?: Tx,
) {
  await (tx ?? db).insert(s.auditLogs).values({
    schoolId: ctx?.school?.id ?? null,
    userId: ctx?.user.id || null,
    action,
    entity,
    entityId: entityId ?? null,
    // In a support session the row stays under the user's id, and names the EDUCOM staff member who really acted.
    meta: ctx?.impersonation ? { ...meta, impersonatedBy: ctx.impersonation.by.id, impersonationId: ctx.impersonation.id } : meta,
    ip: await ipOf(),
  });
}
