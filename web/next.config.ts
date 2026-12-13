import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // brain ships TypeScript source, so Next compiles it along with the app.
  transpilePackages: ["@educom/brain"],
  // Every screen is per-user and per-school, so pages render on request rather than through Cache Components.
  cacheComponents: false,
  // App installers are stored in Vercel Blob but always downloaded from this domain (see src/lib/downloads.ts).
  async rewrites() {
    return [{ source: "/download/files/:version/:name", destination: "https://jf3sx2gdhifezmuz.public.blob.vercel-storage.com/apps/:version/:name" }];
  },
  async headers() {
    return [{ source: "/download/files/:version/:name", headers: [{ key: "Content-Disposition", value: "attachment; filename=\":name\"" }] }];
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
