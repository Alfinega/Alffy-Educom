import type { NextConfig } from "next";
import { FILES_HOST } from "./src/lib/files-host";
import { maintenanceOn } from "./src/lib/maintenance";

// Maintenance mode (src/lib/maintenance.ts) is read when the site is built, so turning it on or off needs a redeploy.
const MAINTENANCE = maintenanceOn();
// Still served during maintenance: build files, the logo, icons, the offline worker, installers, app updates and the version check.
const KEEP = "_next/|brand/|updates/|download/files/|maintenance$|sw\\.js$|favicon\\.ico$|icon\\.svg$|apple-icon\\.png$|manifest\\.webmanifest$|offline-forget\\.html$|api/";

// Content-Security-Policy, rolled out safely on a live site that can't be browser-tested from here.
//
// ENFORCED now: only the directives that are safe by construction (the app has no <base>, no <object>/<embed>, no
// cross-origin forms, and is framed only by itself). These close base-tag injection, plugin/object injection,
// clickjacking and form hijacking with no risk of breaking a page.
//
// REPORT-ONLY: the full policy, including script-src/connect-src/frame-src. Report-only never blocks anything, so it
// can't break live classes, the 3D campus, the code sandbox or video embeds; browsers just POST violations to
// /api/csp-report, which logs them. Once the logs are clean, these move into the enforced policy (docs/brain R-EDU-073).
// script-src keeps 'unsafe-inline'/'unsafe-eval' because there are no nonces yet (Next hydration, the theme script,
// Babylon, spreadsheet formulas); the nonce + 'strict-dynamic' hardening is the step after that.
const CSP_ENFORCE = (frameAncestors: string) =>
  ["base-uri 'none'", "object-src 'none'", `frame-ancestors ${frameAncestors}`, "form-action 'self'"].join("; ");
const CSP_REPORT = (frameAncestors: string) => [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  `frame-ancestors ${frameAncestors}`,
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://apis.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss: blob:",
  "media-src 'self' blob: https:",
  "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://docs.google.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "report-uri /api/csp-report",
].join("; ");
// Switch off powerful browser features the app never uses. Camera, microphone, geolocation, display-capture,
// fullscreen and picture-in-picture are left at their defaults because online classes, screen share and QR
// attendance need them.
const PERMISSIONS_POLICY = "payment=(), usb=(), serial=(), bluetooth=(), hid=(), midi=()";

const nextConfig: NextConfig = {
  // brain ships TypeScript source, so Next compiles it along with the app.
  transpilePackages: ["@educom/brain"],
  // pdfkit reads its built-in font files from its own folder at run time, so it must stay a plain Node package (report card PDFs).
  serverExternalPackages: ["pdfkit"],
  // Arabic report cards use Noto Sans Arabic from src/assets/fonts (src/lib/pdf-text.ts), read at run time by the routes that draw PDFs.
  outputFileTracingIncludes: { "/api/reports/pdf": ["./src/assets/fonts/**"], "/reports": ["./src/assets/fonts/**"], "/reports/**": ["./src/assets/fonts/**"] },
  // Every screen is per-user and per-school, so pages render on request rather than through Cache Components.
  cacheComponents: false,
  // App installers are stored in Cloudflare R2 (or the old Blob store) but always downloaded from this domain (src/lib/files-host.ts).
  async rewrites() {
    const maintenance = MAINTENANCE ? [
      { source: "/api/:path((?!version$|maintenance$).*)", destination: "/api/maintenance" },
      { source: "/", destination: "/maintenance" },
      { source: `/:path((?!${KEEP}).+)`, destination: "/maintenance" },
    ] : [];
    return { beforeFiles: maintenance, fallback: [], afterFiles: [
      { source: "/download/files/:version/:name", destination: `${FILES_HOST}/apps/:version/:name` },
      // Over-the-air app updates (src/lib/app-updates.ts).
      { source: "/updates/files/:path*", destination: `${FILES_HOST}/ota/:path*` },
    ] };
  },
  async headers() {
    return [
      // Baseline security headers on every response: stop MIME sniffing, trim the referrer, force HTTPS, and
      // switch off unused browser features.
      { source: "/:path*", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
      ] },
      // Everything but /oauth: SAMEORIGIN framing, the enforced safe CSP, and the full policy in report-only.
      // /oauth is stricter below (DENY, frame-ancestors none).
      { source: "/:path((?!oauth/).*)", headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: CSP_ENFORCE("'self'") },
        { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT("'self'") },
      ] },
      // Tells the offline worker to show saved copies instead of the maintenance screen where it has them.
      ...(MAINTENANCE ? [{ source: "/:path*", headers: [{ key: "x-educom-maintenance", value: "1" }, { key: "Retry-After", value: "600" }] }] : []),
      { source: "/download/files/:version/:name", headers: [{ key: "Content-Disposition", value: "attachment; filename=\":name\"" }] },
      // The desktop app fetches update scripts from its own origin.
      { source: "/updates/files/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
      // The Claude consent page must never load inside another site's frame (C-EDU-107): same CSP, but framing denied outright.
      { source: "/oauth/:path*", headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: CSP_ENFORCE("'none'") }, { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT("'none'") }] },
      // Offline support (public/sw.js): always check for a newer worker.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
