import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requestMeta, writeAudit } from "@/lib/audit";

// POST /api/admin/stop-impersonate — ends the impersonation session, then
// audits against the restored (real) session.
export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const origin = new URL(req.url).origin;
  const upstream = await fetch(
    new URL("/api/auth/admin/stop-impersonating", req.url),
    {
      method: "POST",
      headers: {
        cookie: req.headers.get("cookie") ?? "",
        "content-type": "application/json",
        origin,
      },
      body: "{}",
    }
  );
  const outHeaders = new Headers();
  for (const c of upstream.headers.getSetCookie()) outHeaders.append("set-cookie", c);
  // Re-read session after stop: identifies the real actor for the audit row.
  const after = await auth.api.getSession({ headers: req.headers });
  const meta = requestMeta(req.headers);
  await writeAudit({
    actorId: after?.user?.id ?? session.user.id,
    action: "auth.impersonate.end",
    targetType: "user",
    targetId: session.user.id,
    ...meta,
    metadata: {},
  });
  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: outHeaders,
  });
}
