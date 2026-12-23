import { NextResponse, type NextRequest } from "next/server";
import { RESUME_COOKIE } from "@/lib/oauth/http";

export const dynamic = "force-dynamic";

/** After signing in, carries on to the Claude consent page saved by /oauth/authorize, and forgets it. */
export function GET(req: NextRequest) {
  const to = req.cookies.get(RESUME_COOKIE)?.value ?? "";
  const out = NextResponse.redirect(new URL(to.startsWith("/oauth/consent?") ? to : "/start", req.nextUrl.origin));
  out.cookies.delete(RESUME_COOKIE);
  return out;
}
