import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // brain ships TypeScript source, so Next compiles it along with the app.
  transpilePackages: ["@educom/brain"],
  // Every screen is per-user and per-school, so pages render on request rather than through Cache Components.
  cacheComponents: false,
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
