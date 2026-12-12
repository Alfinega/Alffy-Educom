import { db, schema as s, type Tx } from "@/db";

export async function audit(
  ctx: { user: { id: string }; school: { id: string } } | null,
  action: string,
  entity: string,
  entityId?: string | null,
  meta: Record<string, unknown> = {},
  tx?: Tx,
) {
  await (tx ?? db).insert(s.auditLogs).values({
    schoolId: ctx?.school.id ?? null,
    userId: ctx?.user.id || null,
    action,
    entity,
    entityId: entityId ?? null,
    meta,
  });
}
