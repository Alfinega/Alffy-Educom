import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/lib/auth";
import { checkAuthorize } from "@/lib/oauth/server";
import { RESUME_COOKIE } from "@/lib/oauth/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Start of the Claude sign-in (C-EDU-107): checks the request, then sends the person to sign in (if needed) and to the consent page. */
export async function GET(req: NextRequest) {
  const res = checkAuthorize(req.nextUrl.searchParams);
  if ("error" in res) {
    if (res.redirect) return NextResponse.redirect(res.redirect);
    return NextResponse.redirect(new URL(`/oauth/consent?error=${encodeURIComponent(res.error)}`, req.nextUrl.origin));
  }
  const consent = `/oauth/consent?req=${encodeURIComponent(res.request)}`;
  if (await getCtx()) return NextResponse.redirect(new URL(consent, req.nextUrl.origin));
  const out = NextResponse.redirect(new URL("/login", req.nextUrl.origin));
  out.cookies.set(RESUME_COOKIE, consent, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: 1800 });
  return out;
}
