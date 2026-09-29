import { db } from "@/lib/db";

export async function getPlatformStats() {
  const since = new Date(Date.now() - 24 * 3600000);
  const now = new Date();
  const [userCount, byRole, institutions, sessions, audit24h, banned, newest, recentAudit] =
    await Promise.all([
      db.user.count(),
      db.user.groupBy({ by: ["role"], _count: true }),
      db.institution.count(),
      db.session.count({ where: { expiresAt: { gt: now } } }),
      db.auditLog.count({ where: { createdAt: { gte: since } } }),
      db.user.count({ where: { banned: true } }),
      db.user.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { name: true, email: true, role: true, createdAt: true },
      }),
      db.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 8,
        select: { id: true, action: true, createdAt: true, actorId: true },
      }),
    ]);
  return { userCount, byRole, institutions, sessions, audit24h, banned, newest, recentAudit };
}

export async function getSchoolStats(institutionId: string) {
  const where = { institutionId };
  const now = new Date();
  const [total, byRole, sessions, newest] = await Promise.all([
    db.user.count({ where }),
    db.user.groupBy({ by: ["role"], where, _count: true }),
    db.session.count({
      where: {
        expiresAt: { gt: now },
        user: { institutionId },
      },
    }),
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { name: true, email: true, role: true },
    }),
  ]);
  return { total, byRole, sessions, newest };
}
