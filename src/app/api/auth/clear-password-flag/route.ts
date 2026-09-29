import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requestMeta, writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

// POST /api/auth/clear-password-flag — called after a successful
// changePassword when requiresPasswordChange was set (e.g. provisioning).
export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await db.user.update({
    where: { id: session.user.id },
    data: { requiresPasswordChange: false },
  });
  await writeAudit({
    actorId: session.user.id,
    action: "auth.password-change",
    targetType: "user",
    targetId: session.user.id,
    ...requestMeta(req.headers),
    metadata: {},
  });
  return NextResponse.json({ ok: true });
}
