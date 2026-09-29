import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requestMeta, writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { canImpersonate, isValidRole } from "@/lib/permissions";

// POST /api/admin/impersonate { userId, reason }
// Owner-locked policy: full downward chain, reason required, 30-min
// sessions (plugin config), every action audit-tagged to the real actor.
// Forwards to the Better Auth plugin endpoint so session issuance stays
// in one audited place.
export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const actorRole = session.user.role;
  if (!actorRole || !isValidRole(actorRole)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { userId, reason } = (await req.json().catch(() => ({}))) as {
    userId?: string;
    reason?: string;
  };
  if (!userId || !reason?.trim() || reason.trim().length < 8) {
    return NextResponse.json(
      { error: "Target user and a reason (min 8 chars) are required." },
      { status: 400 }
    );
  }
  const target = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, institutionId: true, email: true },
  });
  if (!target || !target.role || !isValidRole(target.role)) {
    return NextResponse.json({ error: "Target not found." }, { status: 404 });
  }
  const actor = await db.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, institutionId: true },
  });
  if (!actor?.role || !isValidRole(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const allowed = canImpersonate(
    { role: actor.role, institutionId: actor.institutionId },
    { role: target.role, institutionId: target.institutionId }
  );
  if (!allowed.ok) {
    return NextResponse.json({ error: allowed.reason }, { status: 403 });
  }
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: session.user.id,
    action: "auth.impersonate.start",
    targetType: "user",
    targetId: target.id,
    ...meta,
    metadata: { reason: reason.trim(), targetEmail: target.email },
  });
  const origin = new URL(req.url).origin;
  const upstream = await fetch(
    new URL("/api/auth/admin/impersonate-user", req.url),
    {
      method: "POST",
      headers: {
        cookie: req.headers.get("cookie") ?? "",
        "content-type": "application/json",
        // Server-to-server forward: behave like the browser that called us.
        origin,
        referer: `${origin}/admin`,
      },
      body: JSON.stringify({ userId }),
    }
  );
  const outHeaders = new Headers();
  for (const c of upstream.headers.getSetCookie()) outHeaders.append("set-cookie", c);
  outHeaders.set("content-type", "application/json");
  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: outHeaders,
  });
}
