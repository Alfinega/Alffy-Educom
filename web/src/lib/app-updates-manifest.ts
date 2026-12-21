import { z } from "zod";
import { createHash } from "node:crypto";

/** Builds Expo Updates (Android) and desktop update manifests from an exported app. No server-only imports, so tests can use it. */

export const SITE = "https://educom.alfinega.com";

type ExpoMetadata = { fileMetadata: { android?: { bundle: string; assets: { path: string; ext: string }[] } } };
export type Info = { runtimeVersion: string; createdAt?: string; commit?: string };

export type ExpoAsset = { hash: string; key: string; contentType: string; fileExtension?: string; url: string };
export type ExpoManifest = { id: string; createdAt: string; runtimeVersion: string; launchAsset: ExpoAsset; assets: ExpoAsset[]; metadata: Record<string, string>; extra: Record<string, unknown> };
export type WebManifest = { id: string; createdAt: string; runtimeVersion: string; commit: string | null; scripts: string[] };

const MIME: Record<string, string> = {
  js: "application/javascript", hbc: "application/javascript", bundle: "application/javascript", json: "application/json", html: "text/html; charset=utf-8",
  css: "text/css", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
  ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2", ico: "image/x-icon", map: "application/json",
};
export const mime = (name: string) => MIME[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

/** Expo wants base64url SHA-256 for verification and any stable key; MD5 hex is what Expo's own tools use. */
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("base64url");
const md5 = (b: Uint8Array) => createHash("md5").update(b).digest("hex");

/** A stable UUID per release tag, as the protocol requires a UUID id. */
export function uuidFromTag(tag: string) {
  const h = createHash("sha256").update(tag).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const fileUrl = (tag: string, path: string) => `${SITE}/updates/files/${encodeURIComponent(tag)}/${path.split("/").map(encodeURIComponent).join("/")}`;
/** An app runtime version as the apps send it (for example "1.2.0" or "0.4.0-exp"). */
export const runtimeVersion = z.string().trim().min(1).max(40).regex(/^[\w.-]+$/);

export const manifestKey = (platform: "android" | "web", runtime: string) => `ota/${platform}-${runtime.replace(/[^\w.-]/g, "_")}.json`;

/** Builds the Android manifest from Expo's export metadata. Exported for tests. */
export function buildExpoManifest(tag: string, files: Record<string, Uint8Array>, info: Info, expoConfig: unknown, createdAt: string): ExpoManifest | null {
  const meta = files["android/metadata.json"] && (JSON.parse(new TextDecoder().decode(files["android/metadata.json"])) as ExpoMetadata);
  const android = meta?.fileMetadata.android;
  if (!android) return null;
  const bundle = files[`android/${android.bundle}`];
  if (!bundle) throw new Error(`The update has no ${android.bundle}`);
  return {
    id: uuidFromTag(`${tag}:android`),
    createdAt,
    runtimeVersion: info.runtimeVersion,
    launchAsset: { hash: sha256(bundle), key: md5(bundle), contentType: "application/javascript", url: fileUrl(tag, `android/${android.bundle}`) },
    assets: android.assets.map((a) => {
      const b = files[`android/${a.path}`];
      if (!b) throw new Error(`The update has no ${a.path}`);
      return { hash: sha256(b), key: md5(b), contentType: mime(`x.${a.ext}`), fileExtension: `.${a.ext}`, url: fileUrl(tag, `android/${a.path}`) };
    }),
    metadata: {},
    extra: { expoClient: expoConfig },
  };
}

/** The desktop loader runs these scripts in order, as the exported index.html would. */
export function buildWebManifest(tag: string, files: Record<string, Uint8Array>, info: Info, createdAt: string): WebManifest | null {
  const html = files["web/index.html"] && new TextDecoder().decode(files["web/index.html"]);
  if (!html) return null;
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1].replace(/^\.?\//, "")).filter((p) => files[`web/${p}`]);
  if (!scripts.length) throw new Error("The desktop update has no scripts");
  return { id: uuidFromTag(`${tag}:web`), createdAt, runtimeVersion: info.runtimeVersion, commit: info.commit ?? null, scripts: scripts.map((p) => fileUrl(tag, `web/${p}`)) };
}

