import { AGE_RATINGS, type AgeRating } from "./moderation-rules";

/** A hashtag: starts with a letter, 2 to 30 letters, digits or underscores, not glued to a word before it. Same pattern as migration 0054. */
const TAG = /(^|[^A-Za-z0-9_&])#([A-Za-z][A-Za-z0-9_]{1,29})(?![A-Za-z0-9_])/g;
export const MAX_TAGS = 10;

/** The hashtags in a post, lower case, first use first, at most ten. */
export function extractTags(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(TAG)) {
    const t = m[2].toLowerCase();
    if (!out.includes(t)) out.push(t);
    if (out.length === MAX_TAGS) break;
  }
  return out;
}

/** A tag typed in a search box or link: "#Exams" or "exams" both give "exams"; anything else gives null. */
export function normaliseTag(raw: string | null | undefined): string | null {
  const t = (raw ?? "").trim().replace(/^#/, "");
  return /^[A-Za-z][A-Za-z0-9_]{1,29}$/.test(t) ? t.toLowerCase() : null;
}

/** A share is seen only by people old enough for both the share and the post it shares. */
export function stricterRating(a: string, b: string): AgeRating {
  const i = (r: string) => Math.max(0, AGE_RATINGS.indexOf(r as AgeRating));
  return AGE_RATINGS[Math.max(i(a), i(b))];
}

export type TagUse = { tags: string[]; authorId: string };
export type Trend = { tag: string; people: number; posts: number };

/** Trending topics: tags ranked by how many different people used them, then by posts, then by name. One person repeating a tag counts once. */
export function trending(rows: TagUse[], n = 8): Trend[] {
  const m = new Map<string, { people: Set<string>; posts: number }>();
  for (const r of rows) for (const t of new Set(r.tags)) {
    const e = m.get(t) ?? { people: new Set<string>(), posts: 0 };
    e.people.add(r.authorId); e.posts++;
    m.set(t, e);
  }
  return [...m.entries()].map(([tag, e]) => ({ tag, people: e.people.size, posts: e.posts }))
    .sort((x, y) => y.people - x.people || y.posts - x.posts || x.tag.localeCompare(y.tag)).slice(0, n);
}

/** What a share points at: the original post, even when someone shares a share. */
export const shareTarget = (p: { id: string; sharedPostId: string | null }) => p.sharedPostId ?? p.id;
