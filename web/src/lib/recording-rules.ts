/** Rules for recorded lessons (C-EDU-125), without the database so they can be tested on their own. */

export const KEEP_DAYS = { min: 1, max: 365, usual: 30 } as const;
/** One piece may be at most 4 MB: the most a request to EDUCOM can carry on Vercel. */
export const PART_MAX = 4 * 1024 * 1024;
/** A recording stops at 4 hours or 2 GB, whichever comes first. */
export const RECORDING_MAX_BYTES = 2 * 1024 ** 3;
export const RECORDING_MAX_MS = 4 * 3600_000;
/** Pieces come every few seconds; after this long without one, the class is no longer told it is being recorded. */
export const QUIET_MS = 60_000;
/** The last piece may arrive this long after the lesson has ended. */
export const GRACE_MS = 2 * 60_000;

export type RecordingSetting = { on: boolean; keepDays: number };
export function recordingSetting(r: { on?: boolean; keepDays?: number } | null | undefined): RecordingSetting {
  const d = Number(r?.keepDays);
  return { on: r?.on === true, keepDays: Number.isInteger(d) && d >= KEEP_DAYS.min && d <= KEEP_DAYS.max ? d : KEEP_DAYS.usual };
}

/**
 * EDUCOM's own switch. All of these must be there, or nobody anywhere can record: the word "on" in LESSON_RECORDING,
 * and a private storage bucket of its own. The bucket the app installers are in is open to everyone, so it is refused.
 */
export function platformSwitch(env: Record<string, string | undefined>): { on: boolean; store: "r2" | "folder" | null } {
  const store = env.R2_RECORDINGS_BUCKET && env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
    && env.R2_RECORDINGS_BUCKET !== (env.R2_BUCKET || "educom") ? "r2" as const
    // A folder on this computer, for testing only; never on Vercel.
    : env.RECORDINGS_DIR && !env.VERCEL ? "folder" as const : null;
  return { on: env.LESSON_RECORDING === "on" && store !== null, store };
}

/** Is it recording at this moment, as far as the class should be told? */
export const recordingNow = (r: { endedAt: Date | null; deletedAt: Date | null; lastPartAt: Date }, now = Date.now()) =>
  !r.endedAt && !r.deletedAt && now - r.lastPartAt.getTime() < QUIET_MS;

/** WebM and MP4 files start with these bytes; anything else isn't a recording. */
export function looksLikeVideo(head: Uint8Array, mime: "video/webm" | "video/mp4") {
  if (mime === "video/webm") return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  return String.fromCharCode(...head.slice(4, 8)) === "ftyp";
}

/** Which bytes of the whole file a Range header asks for; null = all of it, "bad" = outside the file. */
export function readRange(header: string | null, total: number): { from: number; to: number } | null | "bad" {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  return from >= total || from > to ? "bad" : { from, to };
}

/** The pieces that hold those bytes, and what to take from each. */
export function piecesFor(parts: { seq: number; bytes: number }[], from: number, to: number) {
  const out: { seq: number; from: number; to: number }[] = [];
  let at = 0;
  for (const p of parts) {
    const end = at + p.bytes - 1;
    if (end >= from && at <= to) out.push({ seq: p.seq, from: Math.max(0, from - at), to: Math.min(p.bytes - 1, to - at) });
    at = end + 1;
  }
  return out;
}
