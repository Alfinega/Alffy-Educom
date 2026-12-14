import "server-only";
import { put } from "@vercel/blob";
import { unzipSync } from "fflate";
import { BLOB_HOST, pruneBlob } from "./downloads";
import { buildExpoManifest, buildWebManifest, manifestKey, mime, type Info } from "./app-updates-manifest";
export { manifestKey, type ExpoManifest, type WebManifest } from "./app-updates-manifest";

/*
 * Over-the-air updates for the EDUCOM apps, served from this domain.
 * The "Publish app update" GitHub Action exports the app's JavaScript for Android and desktop, zips it as
 * ota.zip on a pre-release tagged ota-<time>, then calls /api/updates/sync. syncUpdates() copies those files
 * into Blob (served at /updates/files/... through a rewrite) and writes one manifest per platform:
 *  - Android: an Expo Updates protocol v1 manifest, read by expo-updates at /api/updates/manifest.
 *  - Desktop: a list of scripts, read by the app's own loader at /api/updates/web.
 * Only JavaScript changes go over the air. A change to native code needs a new runtime version and installer.
 */

const RELEASES_API = "https://api.github.com/repos/Alfinega/Alffy-Educom/releases?per_page=30";
const CHANNEL = "ota/channel.json";

type GhRelease = { tag_name: string; published_at: string; assets: { name: string; browser_download_url: string }[] };

export async function readJson<T>(key: string, fresh = false): Promise<T | null> {
  try {
    const res = await fetch(`${BLOB_HOST}/${key}`, fresh ? { cache: "no-store" } : { next: { revalidate: 30 } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Copies the newest app update from GitHub onto this site and publishes its manifests. Does nothing if that's done. */
export async function syncUpdates(): Promise<{ status: "up-to-date" | "synced" | "no-update"; tag?: string; runtimeVersion?: string; platforms?: string[] }> {
  const res = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json", "User-Agent": "educom-site" }, cache: "no-store" });
  if (!res.ok) return { status: "no-update" };
  const rel = ((await res.json()) as GhRelease[])
    .filter((r) => r.tag_name.startsWith("ota-") && r.assets.some((a) => a.name === "ota.zip"))
    .sort((a, b) => b.published_at.localeCompare(a.published_at))[0];
  if (!rel) return { status: "no-update" };
  const current = await readJson<{ tag: string }>(CHANNEL, true);
  if (current?.tag === rel.tag_name) return { status: "up-to-date", tag: rel.tag_name };

  // Keep only the update apps are on now and the new one; older ones are never asked for again.
  await pruneBlob("ota/", [current?.tag ?? "", rel.tag_name]);
  const zip = await fetch(rel.assets.find((a) => a.name === "ota.zip")!.browser_download_url, { redirect: "follow", cache: "no-store" });
  if (!zip.ok) throw new Error(`Couldn't fetch ota.zip (${zip.status})`);
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const info = JSON.parse(new TextDecoder().decode(files["info.json"] ?? new Uint8Array())) as Info;
  if (!info.runtimeVersion) throw new Error("ota.zip has no info.json runtimeVersion");
  const expoConfig = files["expoConfig.json"] ? JSON.parse(new TextDecoder().decode(files["expoConfig.json"])) : {};
  const createdAt = info.createdAt ?? rel.published_at;

  // Build the manifests first, so a broken export fails before anything is copied.
  const android = buildExpoManifest(rel.tag_name, files, info, expoConfig, createdAt);
  const web = buildWebManifest(rel.tag_name, files, info, createdAt);

  // Files first, then manifests: an app never sees a manifest whose files aren't there yet.
  const paths = Object.keys(files).filter((p) => (p.startsWith("android/") || p.startsWith("web/")) && files[p].length > 0);
  for (let i = 0; i < paths.length; i += 8) {
    await Promise.all(paths.slice(i, i + 8).map((p) => put(`ota/${rel.tag_name}/${p}`, Buffer.from(files[p]), {
      access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: mime(p), cacheControlMaxAge: 60 * 60 * 24 * 365,
    })));
  }
  const small = { access: "public" as const, addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 30 };
  if (android) await put(manifestKey("android", info.runtimeVersion), JSON.stringify(android), small);
  if (web) await put(manifestKey("web", info.runtimeVersion), JSON.stringify(web), small);
  await put(CHANNEL, JSON.stringify({ tag: rel.tag_name, runtimeVersion: info.runtimeVersion, at: new Date().toISOString() }), small);
  return { status: "synced", tag: rel.tag_name, runtimeVersion: info.runtimeVersion, platforms: [android && "android", web && "desktop"].filter(Boolean) as string[] };
}
