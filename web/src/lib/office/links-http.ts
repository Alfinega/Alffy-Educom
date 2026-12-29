import "server-only";
import { NextResponse, type NextRequest } from "next/server";

export const LINK_COOKIE = "educom_link";
/** Back to Linked accounts with a message. The page shows only messages it knows (tMessage), as plain text. */
export function linkError(req: NextRequest, message: string) {
  const out = NextResponse.redirect(new URL(`/workspace/links?problem=${encodeURIComponent(message.slice(0, 300))}`, req.nextUrl.origin));
  out.cookies.set(LINK_COOKIE, "", { path: "/api/links", maxAge: 0 });
  return out;
}
