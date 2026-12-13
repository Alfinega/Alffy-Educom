/** The EDUCOM apps' installers, read from the newest GitHub release made by .github/workflows/release-apps.yml. */
export const RELEASES_URL = "https://github.com/Alfinega/Alffy-Educom/releases";
const LATEST_API = "https://api.github.com/repos/Alfinega/Alffy-Educom/releases/latest";

export type Platform = "windows" | "mac" | "linux" | "android";
export type Download = { platform: Platform; label: string; name: string; url: string; size: number; primary: boolean };
export type Release = { version: string; publishedAt: string; url: string; downloads: Download[] };

/** Which file is which, by its name. The first match per platform is the one we recommend. */
const KINDS: { test: RegExp; platform: Platform; label: string }[] = [
  { test: /setup\.exe$/i, platform: "windows", label: "Installer (.exe)" },
  { test: /\.msi$/i, platform: "windows", label: "For IT admins (.msi)" },
  { test: /\.dmg$/i, platform: "mac", label: "Apple silicon and Intel (.dmg)" },
  { test: /\.AppImage$/, platform: "linux", label: "Any Linux (.AppImage)" },
  { test: /\.deb$/i, platform: "linux", label: "Ubuntu, Debian (.deb)" },
  { test: /\.rpm$/i, platform: "linux", label: "Fedora, openSUSE (.rpm)" },
  { test: /\.apk$/i, platform: "android", label: "Android phones and tablets (.apk)" },
];

type GhAsset = { name: string; browser_download_url: string; size: number };
type GhRelease = { tag_name: string; published_at: string; html_url: string; assets: GhAsset[] };

export function pickDownloads(assets: GhAsset[]): Download[] {
  const out: Download[] = [];
  for (const k of KINDS) {
    const a = assets.find((x) => k.test.test(x.name) && !x.name.endsWith(".sig"));
    if (!a) continue;
    out.push({ platform: k.platform, label: k.label, name: a.name, url: a.browser_download_url, size: a.size, primary: !out.some((d) => d.platform === k.platform) });
  }
  return out;
}

/** Null when there is no release yet or GitHub can't be reached; the page then links to the releases list. */
export async function latestRelease(): Promise<Release | null> {
  try {
    const res = await fetch(LATEST_API, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "educom-site" },
      next: { revalidate: 600 }, // GitHub allows 60 unauthenticated calls an hour, so ask at most every 10 minutes.
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const r = (await res.json()) as GhRelease;
    return { version: r.tag_name.replace(/^apps-v/, ""), publishedAt: r.published_at, url: r.html_url, downloads: pickDownloads(r.assets ?? []) };
  } catch {
    return null;
  }
}

export const formatSize = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes > 100 * 1024 * 1024 ? 0 : 1)} MB`;
