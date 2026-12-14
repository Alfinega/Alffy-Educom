import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // brain ships TypeScript source, so Next compiles it along with the app.
  transpilePackages: ["@educom/brain"],
  // Every screen is per-user and per-school, so pages render on request rather than through Cache Components.
  cacheComponents: false,
  // App installers are stored in Vercel Blob but always downloaded from this domain (see src/lib/downloads.ts).
  async rewrites() {
    return [
      { source: "/download/files/:version/:name", destination: "https://jf3sx2gdhifezmuz.public.blob.vercel-storage.com/apps/:version/:name" },
      // Over-the-air app updates (src/lib/app-updates.ts).
      { source: "/updates/files/:path*", destination: "https://jf3sx2gdhifezmuz.public.blob.vercel-storage.com/ota/:path*" },
    ];
  },
  async headers() {
    return [
      { source: "/download/files/:version/:name", headers: [{ key: "Content-Disposition", value: "attachment; filename=\":name\"" }] },
      // The desktop app fetches update scripts from its own origin.
      { source: "/updates/files/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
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
