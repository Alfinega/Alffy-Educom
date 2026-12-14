import type { MetadataRoute } from "next";

/** Lets people add EDUCOM to their home screen, with the official Alffy (Alfinega) emblem as its icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EDUCOM",
    short_name: "EDUCOM",
    description: "School management for Ugandan schools, by Alffy (Alfinega).",
    start_url: "/start",
    display: "standalone",
    background_color: "#0B0C12",
    theme_color: "#0B0C12",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/brand/png/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/png/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/png/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
