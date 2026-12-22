import { NextResponse, type NextRequest } from "next/server";
import { isOwnHost } from "@/lib/site-rules";

/* Schools' own domains (C-EDU-086). A request for a host that isn't EDUCOM's own is shown the school website for that
   domain (src/app/site-host). EDUCOM's own hosts pass straight through, so the app is unchanged for them. */
const appHost = (() => { try { return new URL(process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").hostname; } catch { return "educom.alfinega.com"; } })();

export function proxy(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  if (!host || isOwnHost(host, appHost)) return NextResponse.next();
  const url = req.nextUrl.clone();
  const path = req.nextUrl.pathname === "/" ? "" : req.nextUrl.pathname;
  url.pathname = `/site-host/${encodeURIComponent(host.split(":")[0].toLowerCase())}${path}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Static files, images and the API are never rewritten.
  matcher: ["/((?!_next/|api/|favicon.ico|icon.svg|apple-icon.png|sw.js|manifest.webmanifest).*)"],
};
