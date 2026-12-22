/* Video lessons from links (C-EDU-090). Pure rules: which links are accepted and how they're embedded. No uploads. */

export type VideoSource = { provider: "youtube" | "vimeo" | "file"; ref: string };
export const TITLE_MAX = 200, DESC_MAX = 4000;

/** Accepts YouTube and Vimeo links and direct https links to .mp4 or .webm files. Anything else is refused. */
export function parseVideoUrl(raw: string): { ok: true; source: VideoSource } | { ok: false; error: string } {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { ok: false, error: "Paste the full link, starting with https://." }; }
  if (u.protocol !== "https:") return { ok: false, error: "Use an https:// link." };
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  const yt = (id: string | null | undefined) => (id && /^[A-Za-z0-9_-]{11}$/.test(id) ? { ok: true as const, source: { provider: "youtube" as const, ref: id } } : null);
  if (host === "youtu.be") return yt(u.pathname.slice(1).split("/")[0]) ?? { ok: false, error: "That YouTube link doesn't look complete." };
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const m = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname);
    return yt(m?.[1] ?? u.searchParams.get("v")) ?? { ok: false, error: "That YouTube link doesn't look complete." };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = /\/(?:video\/)?(\d{5,12})(?:\/|$)/.exec(u.pathname);
    return m ? { ok: true, source: { provider: "vimeo", ref: m[1] } } : { ok: false, error: "That Vimeo link doesn't look complete." };
  }
  if (/\.(mp4|webm)$/i.test(u.pathname) && !u.username && !u.password) return { ok: true, source: { provider: "file", ref: u.toString() } };
  return { ok: false, error: "Use a YouTube or Vimeo link, or a direct link to an .mp4 or .webm file." };
}

/** The address the player loads. YouTube uses its privacy-enhanced domain. */
export function embedUrl(s: VideoSource) {
  if (s.provider === "youtube") return `https://www.youtube-nocookie.com/embed/${s.ref}?rel=0`;
  if (s.provider === "vimeo") return `https://player.vimeo.com/video/${s.ref}?dnt=1`;
  return s.ref;
}
export const watchUrl = (s: VideoSource) => (s.provider === "youtube" ? `https://www.youtube.com/watch?v=${s.ref}` : s.provider === "vimeo" ? `https://vimeo.com/${s.ref}` : s.ref);

/** Progress only goes up, and counts as watched at 90%. */
export function nextProgress(prev: number, reported: number) {
  const p = Math.max(0, Math.min(100, Math.round(reported)));
  return Math.max(prev, p);
}
export const WATCHED_AT = 90;
export type ViewState = "not started" | "started" | "watched";
export const viewState = (v: { progress: number; watchedAt: Date | null } | undefined): ViewState => (!v ? "not started" : v.watchedAt || v.progress >= WATCHED_AT ? "watched" : "started");
