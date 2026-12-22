import "server-only";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { ratingsFor } from "./moderation-rules";
import { trending, type Trend } from "./social-rules";

const NONE = "00000000-0000-0000-0000-000000000000";
type Post = typeof s.posts.$inferSelect;

/** The people this user follows in this school, newest first. Only they ever see this list. */
export async function following(userId: string, schoolId: string) {
  return db.select({ userId: s.follows.followeeId, name: s.users.name, followedAt: s.follows.createdAt }).from(s.follows)
    .innerJoin(s.users, eq(s.users.id, s.follows.followeeId))
    .where(and(eq(s.follows.followerId, userId), eq(s.follows.schoolId, schoolId))).orderBy(desc(s.follows.createdAt));
}

export async function followingIds(userId: string, schoolId: string) {
  const r = await db.select({ id: s.follows.followeeId }).from(s.follows).where(and(eq(s.follows.followerId, userId), eq(s.follows.schoolId, schoolId)));
  return r.map((x) => x.id);
}

/** Trending topics this week, from posts this viewer could see. */
export async function trendingFor(schoolId: string, age: number | null, n = 8): Promise<Trend[]> {
  const rows = await db.select({ tags: s.posts.tags, authorId: s.posts.authorId }).from(s.posts).where(and(
    eq(s.posts.schoolId, schoolId), isNull(s.posts.hiddenAt), inArray(s.posts.ageRating, ratingsFor(age)),
    gt(s.posts.createdAt, new Date(Date.now() - 7 * 86400_000)), ne(s.posts.tags, sql`'{}'::text[]`)));
  return trending(rows, n);
}

/** Share counts (visible shares only) and the originals of any shares among these posts. */
export async function shareInfo(posts: Pick<Post, "id" | "sharedPostId">[], age: number | null) {
  const ids = posts.map((p) => p.id).concat(NONE);
  const orig = [...new Set(posts.map((p) => p.sharedPostId).filter((x): x is string => !!x))].concat(NONE);
  const [counts, originals] = await Promise.all([
    db.select({ id: s.posts.sharedPostId, n: count() }).from(s.posts).where(and(inArray(s.posts.sharedPostId, ids), isNull(s.posts.hiddenAt), isNotNull(s.posts.sharedPostId))).groupBy(s.posts.sharedPostId),
    db.select({ id: s.posts.id, authorId: s.posts.authorId, name: s.users.name, body: s.posts.body, hiddenAt: s.posts.hiddenAt, ageRating: s.posts.ageRating, createdAt: s.posts.createdAt })
      .from(s.posts).innerJoin(s.users, eq(s.users.id, s.posts.authorId)).where(inArray(s.posts.id, orig)),
  ]);
  const ok = ratingsFor(age) as string[];
  return {
    shares: new Map(counts.map((c) => [c.id!, c.n])),
    /** null = the original was removed or hidden, or isn't for this viewer's age. */
    original: (id: string | null) => {
      if (!id) return undefined;
      const o = originals.find((x) => x.id === id);
      return o && !o.hiddenAt && ok.includes(o.ageRating) ? o : null;
    },
  };
}
