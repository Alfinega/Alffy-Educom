import type { NextConfig } from "next";
import { FILES_HOST } from "./src/lib/files-host";
import { maintenanceOn } from "./src/lib/maintenance";

// Maintenance mode (src/lib/maintenance.ts) is read when the site is built, so turning it on or off needs a redeploy.
const MAINTENANCE = maintenanceOn();
// Still served during maintenance: build files, the logo, icons, the offline worker, installers, app updates and the version check.
const KEEP = "_next/|brand/|updates/|download/files/|maintenance$|sw\\.js$|favicon\\.ico$|icon\\.svg$|apple-icon\\.png$|manifest\\.webmanifest$|offline-forget\\.html$|api/";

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
      // Baseline security headers on every response: stop MIME sniffing, trim the referrer, and force HTTPS.
      // No content Content-Security-Policy yet: the app has inline theme scripts, 3D (Babylon), live-class media
      // and embeds, so a CSP needs its own tested change (see docs/brain RISKS R-EDU-073).
      { source: "/:path*", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ] },
      // Clickjacking: nothing but EDUCOM itself may frame an EDUCOM page. /oauth is stricter below (DENY), so it's left out here.
      { source: "/:path((?!oauth/).*)", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      // Tells the offline worker to show saved copies instead of the maintenance screen where it has them.
      ...(MAINTENANCE ? [{ source: "/:path*", headers: [{ key: "x-educom-maintenance", value: "1" }, { key: "Retry-After", value: "600" }] }] : []),
      { source: "/download/files/:version/:name", headers: [{ key: "Content-Disposition", value: "attachment; filename=\":name\"" }] },
      // The desktop app fetches update scripts from its own origin.
      { source: "/updates/files/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
      // The Claude consent page must never load inside another site's frame (C-EDU-107).
      { source: "/oauth/:path*", headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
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
