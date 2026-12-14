import "server-only";
import { FILES_HOST } from "./files-host";
import { pruneFiles, putFile } from "./file-store";

/**
 * The EDUCOM apps' installers. GitHub Actions (release-apps.yml) builds them onto a GitHub release;
 * syncFromGitHub() copies the newest release into this site's Vercel Blob store, and visitors download
 * them from /download/files/... on this domain (a rewrite in next.config.ts), never from GitHub.
 */
const LATEST_API = "https://api.github.com/repos/Alfinega/Alffy-Educom/releases/latest";
/** Where the files are stored (src/lib/files-host.ts). */
export const BLOB_HOST = FILES_HOST;
const MANIFEST = "apps/latest.json";

export type Platform = "windows" | "mac" | "linux" | "android" | "ios";
export type Download = { platform: Platform; label: string; name: string; size: number; primary: boolean; href: string };
export type Release = { version: string; publishedAt: string; downloads: Download[] };

/** Which file is which, by its name. The first match per platform is the one we recommend. */
const KINDS: { test: RegExp; platform: Platform; label: string }[] = [
  { test: /setup\.exe$/i, platform: "windows", label: "Installer (.exe)" },
  { test: /\.msi$/i, platform: "windows", label: "For IT admins (.msi)" },
  { test: /\.dmg$/i, platform: "mac", label: "Apple silicon and Intel (.dmg)" },
  { test: /\.AppImage$/, platform: "linux", label: "Any Linux (.AppImage)" },
  { test: /\.deb$/i, platform: "linux", label: "Ubuntu, Debian (.deb)" },
  { test: /\.rpm$/i, platform: "linux", label: "Fedora, openSUSE (.rpm)" },
  { test: /\.apk$/i, platform: "android", label: "Android phones and tablets (.apk)" },
  { test: /\.ipa$/i, platform: "ios", label: "iPhone and iPad, unsigned (.ipa)" },
];

type GhAsset = { name: string; browser_download_url: string; size: number };
type GhRelease = { tag_name: string; published_at: string; assets: GhAsset[] };
type Manifest = { version: string; publishedAt: string; files: Omit<Download, "href">[] };

const fileHref = (version: string, name: string) => `/download/files/${encodeURIComponent(version)}/${encodeURIComponent(name)}`;

export function pickFiles(assets: GhAsset[]): (Omit<Download, "href"> & { source: string })[] {
  const out: (Omit<Download, "href"> & { source: string })[] = [];
  for (const k of KINDS) {
    const a = assets.find((x) => k.test.test(x.name));
    if (!a) continue;
    out.push({ platform: k.platform, label: k.label, name: a.name, size: a.size, source: a.browser_download_url, primary: !out.some((d) => d.platform === k.platform) });
  }
  return out;
}

async function readManifest(fresh = false): Promise<Manifest | null> {
  try {
    const res = await fetch(`${BLOB_HOST}/${MANIFEST}`, fresh ? { cache: "no-store" } : { next: { revalidate: 60 } });
    return res.ok ? ((await res.json()) as Manifest) : null;
  } catch {
    return null;
  }
}

/** The newest release that has been copied to this site. Null until the first sync. */
export async function latestRelease(): Promise<Release | null> {
  const m = await readManifest();
  if (!m) return null;
  return { version: m.version, publishedAt: m.publishedAt, downloads: m.files.map((f) => ({ ...f, href: fileHref(m.version, f.name) })) };
}

/**
 * Copies the newest GitHub release's installers into Blob and then publishes the manifest, so the page
 * only ever links to files that are already there. Does nothing when that version is already copied.
 */
export async function syncFromGitHub(): Promise<{ status: "up-to-date" | "synced" | "no-release"; version?: string; files?: string[] }> {
  const res = await fetch(LATEST_API, { headers: { Accept: "application/vnd.github+json", "User-Agent": "educom-site" }, cache: "no-store" });
  if (!res.ok) return { status: "no-release" };
  const rel = (await res.json()) as GhRelease;
  const version = rel.tag_name.replace(/^apps-v/, "");
  const files = pickFiles(rel.assets ?? []);
  if (files.length === 0) return { status: "no-release" };

  const current = await readManifest(true);
  const have = new Set(current?.version === version ? current.files.map((f) => `${f.name}:${f.size}`) : []);
  if (files.every((f) => have.has(`${f.name}:${f.size}`))) return { status: "up-to-date", version, files: files.map((f) => f.name) };

  // Make room first: keep only the version the page links to now and the one being copied.
  await pruneFiles("apps/", [current?.version ?? "", version]);
  for (const f of files) {
    if (have.has(`${f.name}:${f.size}`)) continue;
    const dl = await fetch(f.source, { redirect: "follow", cache: "no-store" });
    if (!dl.ok || !dl.body) throw new Error(`Couldn't fetch ${f.name} from the release (${dl.status})`);
    await putFile(`apps/${version}/${f.name}`, dl.body, { contentType: "application/octet-stream", maxAge: 60 * 60 * 24 * 365 });
  }
  const manifest: Manifest = { version, publishedAt: rel.published_at, files: files.map((f) => ({ platform: f.platform, label: f.label, name: f.name, size: f.size, primary: f.primary })) };
  await putFile(MANIFEST, JSON.stringify(manifest), { contentType: "application/json", maxAge: 60 });
  await pruneFiles("apps/", [version]);
  return { status: "synced", version, files: files.map((f) => f.name) };
}

export const formatSize = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes > 100 * 1024 * 1024 ? 0 : 1)} MB`;
