import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requestMeta, writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { isValidRole, rank } from "@/lib/permissions";

// POST /api/admin/ban { userId, reason?, days? } — bans + revokes all
// sessions. Unban with { userId, lift: true }.
export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  const actorRole = session?.user?.role;
  if (!session?.user || !actorRole || !isValidRole(actorRole)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (actorRole !== "system_master" && actorRole !== "system_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { userId, reason, days, lift } = (await req.json().catch(
    () => ({})
  )) as { userId?: string; reason?: string; days?: number; lift?: boolean };
  if (!userId) {
    return NextResponse.json({ error: "userId required." }, { status: 400 });
  }
  const target = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, email: true },
  });
  if (!target?.role || !isValidRole(target.role)) {
    return NextResponse.json({ error: "Target not found." }, { status: 404 });
  }
  if (target.role === "system_master" || rank(actorRole) <= rank(target.role)) {
    return NextResponse.json(
      { error: "Cannot change a peer or higher role." },
      { status: 403 }
    );
  }
  const meta = requestMeta(req.headers);
  if (lift) {
    await db.user.update({
      where: { id: userId },
      data: { banned: false, banReason: null, banExpires: null },
    });
    await writeAudit({
      actorId: session.user.id,
      action: "admin.unban",
      targetType: "user",
      targetId: userId,
      ...meta,
      metadata: { targetEmail: target.email },
    });
    return NextResponse.json({ ok: true });
  }
  const banExpires =
    typeof days === "number" && days > 0
      ? new Date(Date.now() + days * 86400000)
      : null;
  await db.user.update({
    where: { id: userId },
    data: { banned: true, banReason: reason ?? null, banExpires },
  });
  // Banned users keep no sessions: revoke everything now (the session
  // hook blocks future logins).
  await db.session.deleteMany({ where: { userId } });
  await writeAudit({
    actorId: session.user.id,
    action: "admin.ban",
    targetType: "user",
    targetId: userId,
    ...meta,
    metadata: { targetEmail: target.email, reason: reason ?? null, days: days ?? null },
  });
  return NextResponse.json({ ok: true });
}
