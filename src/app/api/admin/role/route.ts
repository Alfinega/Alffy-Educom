import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requestMeta, writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { isValidRole, rank } from "@/lib/permissions";

// POST /api/admin/role { userId, role } — assign a strictly lower role.
// System Master assignment is reserved to the System Master.
export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  const actorRole = session?.user?.role;
  if (!session?.user || !actorRole || !isValidRole(actorRole)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (actorRole !== "system_master" && actorRole !== "system_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { userId, role } = (await req.json().catch(() => ({}))) as {
    userId?: string;
    role?: string;
  };
  if (!userId || !role || !isValidRole(role)) {
    return NextResponse.json({ error: "Valid userId and role required." }, { status: 400 });
  }
  if (role === "system_master" && actorRole !== "system_master") {
    return NextResponse.json(
      { error: "Only the System Master grants that role." },
      { status: 403 }
    );
  }
  if (rank(actorRole) <= rank(role) && actorRole !== "system_master") {
    return NextResponse.json(
      { error: "Cannot grant a peer or higher role." },
      { status: 403 }
    );
  }
  const target = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });
  if (!target) {
    return NextResponse.json({ error: "Target not found." }, { status: 404 });
  }
  await db.user.update({ where: { id: userId }, data: { role } });
  await writeAudit({
    actorId: session.user.id,
    action: "admin.set-role",
    targetType: "user",
    targetId: userId,
    ...requestMeta(req.headers),
    metadata: { targetEmail: target.email, role },
  });
  return NextResponse.json({ ok: true });
}
