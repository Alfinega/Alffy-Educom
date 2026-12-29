import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/lib/auth";
import { Forbidden } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { isProvider } from "@/lib/office/links-rules";
import { authorizeUrl, newState } from "@/lib/office/links-api";
import { assertMayLink } from "@/lib/office/links";
import { LINK_COOKIE, linkError } from "@/lib/office/links-http";
import { sealFor } from "@/lib/totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sends the person to Google or GitHub to agree to the link (C-EDU-131). What comes back is checked against this browser's sealed cookie. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!isProvider(provider)) return new Response("Not found", { status: 404 });
  // Only from EDUCOM's own pages, so another site can't start a link in someone's name.
  if (!["same-origin", null].includes(req.headers.get("sec-fetch-site"))) return NextResponse.redirect(new URL("/workspace/links", req.nextUrl.origin));
  const ctx = await getCtx();
  if (!ctx) return NextResponse.redirect(new URL("/login", req.nextUrl.origin));
  try { await assertMayLink(ctx, provider); } catch (e) { if (e instanceof Forbidden || e instanceof UserError) return linkError(req, e.message); throw e; }
  const s = newState();
  const out = NextResponse.redirect(authorizeUrl(provider, s));
  out.headers.set("cache-control", "no-store");
  out.cookies.set(LINK_COOKIE, sealFor("link-state", JSON.stringify({ ...s, p: provider, u: ctx.user.id, sc: ctx.school.id, exp: Date.now() + 600_000 })), { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/api/links", maxAge: 600 });
  return out;
}
