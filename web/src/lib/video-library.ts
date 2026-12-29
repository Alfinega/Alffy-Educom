import "server-only";
import { and, asc, count, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { Forbidden, type Ctx } from "./auth";
import { UserError } from "./errors";
import type { VideoSource } from "./video-rules";
import { readLibraryVideo, type LibraryInput } from "./video-library-rules";

/* EDUCOM's own video library (C-EDU-124). EDUCOM staff keep it; teachers of every school look through the published videos and
   add them to their classes. A class's copy plays the library's link, so taking a video down stops it everywhere at once. */

const teaches = (ctx: Ctx) => ctx.perms.has("learning.teach") || ctx.perms.has("settings.manage");
const staffOnly = (ctx: Ctx) => { if (ctx.impersonation || (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin")) throw new Forbidden("Only EDUCOM staff keep the video library."); };
type Row = typeof s.libraryVideos.$inferSelect;
/** What a teacher sees. The note on rights stays with EDUCOM. */
const shown = (v: Row) => ({ id: v.id, title: v.title, description: v.description, source: { provider: v.provider, ref: v.ref } as VideoSource, subject: v.subject, levels: v.levels, topic: v.topic, credit: v.credit });
const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

export const libraryHasVideos = async () => !!(await db.select({ id: s.libraryVideos.id }).from(s.libraryVideos).where(eq(s.libraryVideos.published, true)).limit(1)).length;

/** Published videos for a teacher, by words, subject and class level. */
export async function browseLibrary(ctx: Ctx, f: { q?: string; subject?: string; level?: string; limit?: number; offset?: number } = {}) {
  if (!teaches(ctx)) throw new Forbidden("Only teachers use the video library.");
  const q = (f.q ?? "").trim().slice(0, 100), where: SQL[] = [eq(s.libraryVideos.published, true)];
  if (q) where.push(or(ilike(s.libraryVideos.title, like(q)), ilike(s.libraryVideos.topic, like(q)), ilike(s.libraryVideos.subject, like(q)), ilike(s.libraryVideos.description, like(q)))!);
  if (f.subject) where.push(eq(s.libraryVideos.subject, f.subject));
  if (f.level) where.push(sql`${f.level.toUpperCase()} = any(${s.libraryVideos.levels})`);
  const [rows, [{ n }], facets] = await Promise.all([
    db.select().from(s.libraryVideos).where(and(...where)).orderBy(asc(s.libraryVideos.subject), asc(s.libraryVideos.topic), asc(s.libraryVideos.title), asc(s.libraryVideos.id)).limit(Math.min(100, f.limit ?? 30)).offset(Math.max(0, f.offset ?? 0)),
    db.select({ n: count() }).from(s.libraryVideos).where(and(...where)),
    db.select({ subject: s.libraryVideos.subject, levels: s.libraryVideos.levels }).from(s.libraryVideos).where(eq(s.libraryVideos.published, true)),
  ]);
  return { videos: rows.map(shown), total: n, subjects: [...new Set(facets.map((x) => x.subject))].sort((a, b) => a.localeCompare(b)), levels: [...new Set(facets.flatMap((x) => x.levels))].sort((a, b) => a.localeCompare(b, "en", { numeric: true })) };
}

export async function libraryVideo(ctx: Ctx, id: string) {
  if (!teaches(ctx)) throw new Forbidden("Only teachers use the video library.");
  const v = await db.query.libraryVideos.findFirst({ where: and(eq(s.libraryVideos.id, id), eq(s.libraryVideos.published, true)) });
  if (!v) throw new UserError("That video isn't in the library any more.");
  return shown(v);
}

/** For EDUCOM staff: every video, with the note on rights and how many classes' copies there are. */
export async function manageLibrary(ctx: Ctx) {
  staffOnly(ctx);
  const [rows, used] = await Promise.all([db.select().from(s.libraryVideos).orderBy(desc(s.libraryVideos.createdAt)).limit(2000),
    db.select({ id: s.videoLessons.libraryVideoId, n: count() }).from(s.videoLessons).where(sql`${s.videoLessons.libraryVideoId} is not null`).groupBy(s.videoLessons.libraryVideoId)]);
  return rows.map((r) => ({ ...shown(r), rights: r.rights, published: r.published, used: used.find((u) => u.id === r.id)?.n ?? 0 }));
}

export async function saveLibraryVideo(ctx: Ctx, id: string | null, input: LibraryInput) {
  staffOnly(ctx);
  const r = readLibraryVideo(input);
  if (!r.ok) throw new UserError(r.error);
  const { source, ...v } = r.value, values = { ...v, provider: source.provider, ref: source.ref };
  const same = await db.query.libraryVideos.findFirst({ where: and(eq(s.libraryVideos.provider, source.provider), eq(s.libraryVideos.ref, source.ref)) });
  if (same && same.id !== id) throw new UserError(`That video is already in the library as ${same.title}.`);
  const was = id ? await db.query.libraryVideos.findFirst({ where: eq(s.libraryVideos.id, id) }) : null;
  if (id && !was) throw new UserError("Video not found.");
  const [row] = id ? await db.update(s.libraryVideos).set({ ...values, updatedAt: new Date() }).where(eq(s.libraryVideos.id, id)).returning({ id: s.libraryVideos.id })
    : await db.insert(s.libraryVideos).values({ ...values, createdBy: ctx.user.id }).returning({ id: s.libraryVideos.id });
  await audit({ user: ctx.user, school: null }, !was ? "library_video.add" : was.published && !v.published ? "library_video.down" : "library_video.update", "library_video", row.id, { title: v.title, published: v.published });
  return row.id;
}

/** Deletes a video no class uses. One in use is taken down instead, so what learners watched isn't lost. */
export async function deleteLibraryVideo(ctx: Ctx, id: string) {
  staffOnly(ctx);
  const v = await db.query.libraryVideos.findFirst({ where: eq(s.libraryVideos.id, id) });
  if (!v) throw new UserError("Video not found.");
  const [{ n }] = await db.select({ n: count() }).from(s.videoLessons).where(eq(s.videoLessons.libraryVideoId, id));
  if (n) throw new UserError("Teachers have added this video to their classes. Take it down instead; that stops it everywhere.");
  await db.delete(s.libraryVideos).where(eq(s.libraryVideos.id, id));
  await audit({ user: ctx.user, school: null }, "library_video.delete", "library_video", id, { title: v.title });
}
