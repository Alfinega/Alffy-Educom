import { db } from "@/lib/db";
import { AdminConsole, type AdminUser, type AuditRow } from "./console";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const [users, audit] = await Promise.all([
    db.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        banned: true,
        institutionId: true,
        createdAt: true,
      },
    }),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);
  const safeUsers: AdminUser[] = users.map((u) => ({
    ...u,
    createdAt: u.createdAt.toISOString(),
  }));
  const safeAudit: AuditRow[] = audit.map((a) => ({
    id: a.id,
    createdAt: a.createdAt.toISOString(),
    actorId: a.actorId,
    action: a.action,
    targetId: a.targetId,
  }));
  return <AdminConsole users={safeUsers} audit={safeAudit} />;
}
