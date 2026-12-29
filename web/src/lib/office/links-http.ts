import "server-only";
import { NextResponse, type NextRequest } from "next/server";

export const LINK_COOKIE = "educom_link";
/** Why the last try to link didn't work, for the page to show once. A cookie, so nobody can put words on the page with a web address. */
export const NOTE_COOKIE = "educom_link_note";
export function linkError(req: NextRequest, message: string) {
  const out = NextResponse.redirect(new URL("/workspace/links?linked=no", req.nextUrl.origin));
  out.headers.set("cache-control", "no-store");
  out.cookies.set(LINK_COOKIE, "", { path: "/api/links", maxAge: 0 });
  out.cookies.set(NOTE_COOKIE, message.slice(0, 300), { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/workspace/links", maxAge: 60 });
  return out;
}
