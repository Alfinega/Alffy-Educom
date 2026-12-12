import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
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
