import { registerClient } from "@/lib/oauth/server";
import { json, options } from "@/lib/oauth/http";
import { underLimit } from "@/lib/email-sign-in";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Dynamic client registration (RFC 7591) for Claude's connector (C-EDU-107). Nothing is stored. */
export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!(await underLimit(`oauth-register:${ip}`, 30, 3600))) return json({ error: "too_many_requests", error_description: "Too many registrations. Try again in an hour." }, 429);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "invalid_client_metadata", error_description: "Send the registration as JSON." }, 400);
  const res = registerClient(body);
  return "error" in res ? json(res, 400) : json(res, 201);
}
export const OPTIONS = options;
