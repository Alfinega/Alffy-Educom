import { NextResponse, type NextRequest } from "next/server";
import { Forbidden, getCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { isProvider } from "@/lib/office/links-rules";
import { finishLink } from "@/lib/office/links";
import { LINK_COOKIE, linkError } from "@/lib/office/links-http";
import { unsealFor } from "@/lib/totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Saved = { state: string; verifier: string; p: string; u: string; sc: string; exp: number };

/** Where Google and GitHub send the person back (C-EDU-131). The code is used only if this browser started the link, for the same person and school. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!isProvider(provider)) return new Response("Not found", { status: 404 });
  const ctx = await getCtx();
  if (!ctx) return NextResponse.redirect(new URL("/login", req.nextUrl.origin));
  const q = req.nextUrl.searchParams;
  let saved: Saved | null = null;
  try { saved = JSON.parse(unsealFor("link-state", req.cookies.get(LINK_COOKIE)?.value ?? "")) as Saved; } catch { /* missing or tampered */ }
  if (!saved || saved.p !== provider || saved.u !== ctx.user.id || saved.sc !== ctx.school.id || saved.exp < Date.now() || saved.state !== q.get("state")) return linkError(req, "That sign-in took too long or was already used. Try linking again.");
  if (q.get("error") || !q.get("code")) return linkError(req, "Nothing was linked, because you didn't agree on the other site.");
  try { await finishLink(ctx, provider, q.get("code")!, saved.verifier); } catch (e) { if (e instanceof Forbidden || e instanceof UserError) return linkError(req, e.message); throw e; }
  const out = NextResponse.redirect(new URL(`/workspace/links?linked=${provider}`, req.nextUrl.origin));
  out.cookies.set(LINK_COOKIE, "", { path: "/api/links", maxAge: 0 });
  return out;
}
