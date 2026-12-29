import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { activeYear } from "./queries";
import { chatGraph } from "./chat";
import { libraryVideo } from "./video-library";
import { DESC_MAX, TITLE_MAX, WATCHED_AT, nextProgress, parseVideoUrl, viewState, type VideoSource } from "./video-rules";

/* Video lessons from links (C-EDU-090), shared by the screens and the API.
   Teachers add videos for classes they teach; admins can add for the whole school. Students see their class's videos,
   parents their children's. Staff who teach can watch all of the school's videos; owners and admins edit. */

const isAdmin = (ctx: Ctx) => ctx.perms.has("settings.manage");
const isTeacher = (ctx: Ctx) => ctx.perms.has("learning.teach");
export const mayUseVideos = (ctx: Ctx) => isTeacher(ctx) || isAdmin(ctx) || ctx.perms.has("learning.study") || ctx.perms.has("portal");
function assertUse(ctx: Ctx) { if (!mayUseVideos(ctx)) throw new Forbidden("Video lessons aren't part of your account."); }

/** Classes this person may assign a video to: every class for admins, the classes they teach for staff (chat's rule). */
export async function assignableClasses(ctx: Ctx) {
  if (!isTeacher(ctx) && !isAdmin(ctx)) return [];
  const streams = await db.select({ id: s.streams.id, name: s.streams.name, level: s.levels.name, sort: s.levels.sortOrder }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(eq(s.streams.schoolId, ctx.school.id));
  const mine = isAdmin(ctx) ? streams : await chatGraph(ctx.school.id).then((g) => { const own = g.staffStreams(ctx.user.id); return streams.filter((x) => own.has(x.id)); });
  return mine.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)).map((x) => ({ id: x.id, name: `${x.level} ${x.name}` }));
}

/** The classes a student is in, or a parent's children are in, this year. */
async function myStreams(ctx: Ctx) {
  const year = await activeYear(ctx.school.id);
  if (!year) return [];
  const own = await db.select({ st: s.enrolments.streamId }).from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), eq(s.students.schoolId, ctx.school.id), eq(s.students.userId, ctx.user.id)));
  const kids = await db.select({ st: s.enrolments.streamId }).from(s.enrolments).innerJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.enrolments.studentId))
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), eq(s.guardians.userId, ctx.user.id), eq(s.guardians.schoolId, ctx.school.id)));
  return [...new Set([...own, ...kids].map((x) => x.st))];
}

type Video = typeof s.videoLessons.$inferSelect;
async function classesOf(ids: string[]) {
  return ids.length ? db.select({ videoId: s.videoLessonClasses.videoId, streamId: s.videoLessonClasses.streamId, name: s.streams.name, level: s.levels.name }).from(s.videoLessonClasses)
    .innerJoin(s.streams, eq(s.streams.id, s.videoLessonClasses.streamId)).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(inArray(s.videoLessonClasses.videoId, ids)) : [];
}

/** Videos that came from EDUCOM's library play the library's own link, and stop for learners once EDUCOM takes them down (C-EDU-124). */
async function fromLibrary(rows: Video[]) {
  const ids = [...new Set(rows.map((v) => v.libraryVideoId).filter((x): x is string => !!x))];
  return new Map((ids.length ? await db.select({ id: s.libraryVideos.id, provider: s.libraryVideos.provider, ref: s.libraryVideos.ref, published: s.libraryVideos.published, credit: s.libraryVideos.credit }).from(s.libraryVideos).where(inArray(s.libraryVideos.id, ids)) : []).map((x) => [x.id, x]));
}

async function canSee(ctx: Ctx, v: Video, streams?: string[]) {
  if (v.ownerId === ctx.user.id || isAdmin(ctx) || isTeacher(ctx)) return true;
  if (v.archived || (v.libraryVideoId && !(await fromLibrary([v])).get(v.libraryVideoId)?.published)) return false;
  if (v.wholeSchool) return true;
  const mine = streams ?? (await myStreams(ctx));
  const cls = await classesOf([v.id]);
  return cls.some((c) => mine.includes(c.streamId));
}
const mayEdit = (ctx: Ctx, v: Video) => v.ownerId === ctx.user.id || isAdmin(ctx);

export async function listVideos(ctx: Ctx, opts: { mine?: boolean } = {}) {
  assertUse(ctx);
  const all = await db.select().from(s.videoLessons).where(eq(s.videoLessons.schoolId, ctx.school.id)).orderBy(desc(s.videoLessons.createdAt)).limit(500);
  const streams = isTeacher(ctx) || isAdmin(ctx) ? [] : await myStreams(ctx);
  const [cls, lib] = await Promise.all([classesOf(all.map((v) => v.id)), fromLibrary(all)]);
  const down = (v: Video) => !!v.libraryVideoId && !lib.get(v.libraryVideoId)?.published;
  const visible = all.filter((v) => {
    if (opts.mine) return v.ownerId === ctx.user.id;
    if (v.ownerId === ctx.user.id || isAdmin(ctx) || isTeacher(ctx)) return true;
    return !v.archived && !down(v) && (v.wholeSchool || cls.some((c) => c.videoId === v.id && streams.includes(c.streamId)));
  });
  const views = visible.length ? await db.select().from(s.videoViews).where(and(eq(s.videoViews.userId, ctx.user.id), inArray(s.videoViews.videoId, visible.map((v) => v.id)))) : [];
  const subjects = new Map((await db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id))).map((x) => [x.id, x.name]));
  const owners = new Map((visible.length ? await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, [...new Set(visible.map((v) => v.ownerId))])) : []).map((x) => [x.id, x.name]));
  return visible.map((v) => {
    const mine = views.find((x) => x.videoId === v.id), from = v.libraryVideoId ? lib.get(v.libraryVideoId) : undefined;
    return {
      id: v.id, title: v.title, description: v.description, source: { provider: from?.provider ?? v.provider, ref: from?.ref ?? v.ref } as VideoSource, libraryVideoId: v.libraryVideoId, credit: from?.credit ?? null, takenDown: down(v), subject: v.subjectId ? subjects.get(v.subjectId) ?? null : null, subjectId: v.subjectId,
      wholeSchool: v.wholeSchool, archived: v.archived, owner: owners.get(v.ownerId) ?? "Someone", ownerId: v.ownerId, createdAt: v.createdAt, editable: mayEdit(ctx, v),
      classes: cls.filter((c) => c.videoId === v.id).map((c) => ({ id: c.streamId, name: `${c.level} ${c.name}` })), progress: mine?.progress ?? 0, state: viewState(mine),
    };
  });
}

export async function getVideo(ctx: Ctx, id: string) {
  assertUse(ctx);
  const v = await db.query.videoLessons.findFirst({ where: and(eq(s.videoLessons.id, id), eq(s.videoLessons.schoolId, ctx.school.id)) });
  if (!v || !(await canSee(ctx, v))) throw new UserError("Video not found.");
  return (await listVideos(ctx)).find((x) => x.id === id) ?? (() => { throw new UserError("Video not found."); })();
}

type Input = { title: string; description?: string; url: string; libraryVideoId?: string | null; subjectId?: string | null; classIds: string[]; wholeSchool?: boolean };
async function checked(ctx: Ctx, v: Input) {
  const t = v.title.trim();
  if (!t) throw new UserError("Give the video a title.");
  if (t.length > TITLE_MAX) throw new UserError(`Keep the title under ${TITLE_MAX} characters.`);
  if ((v.description ?? "").length > DESC_MAX) throw new UserError(`Keep the description under ${DESC_MAX.toLocaleString("en-GB")} characters.`);
  const p = v.libraryVideoId ? { ok: true as const, source: await db.query.libraryVideos.findFirst({ where: eq(s.libraryVideos.id, v.libraryVideoId) }).then((x) => ({ provider: x!.provider, ref: x!.ref }) as VideoSource) } : parseVideoUrl(v.url);
  if (!p.ok) throw new UserError(p.error);
  if (v.wholeSchool && !isAdmin(ctx)) throw new Forbidden("Only school admins share a video with the whole school.");
  const classIds = [...new Set(v.classIds)];
  if (!v.wholeSchool && !classIds.length) throw new UserError("Pick at least one class.");
  const allowed = new Set((await assignableClasses(ctx)).map((c) => c.id));
  if (classIds.some((c) => !allowed.has(c))) throw new UserError("You can only add videos for classes you teach.");
  if (v.subjectId && !(await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, v.subjectId), eq(s.subjects.schoolId, ctx.school.id)) }))) throw new UserError("Subject not found.");
  return { title: await moderate(ctx, "video", t), description: v.description?.trim() ? await moderate(ctx, "video", v.description.trim()) : "", source: p.source, classIds, subjectId: v.subjectId ?? null, wholeSchool: !!v.wholeSchool };
}

export async function addVideo(ctx: Ctx, v: Input) {
  assertUse(ctx);
  if (!isTeacher(ctx) && !isAdmin(ctx)) throw new Forbidden("Only teachers add video lessons.");
  if (v.libraryVideoId) await libraryVideo(ctx, v.libraryVideoId);
  const c = await checked(ctx, v);
  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(s.videoLessons).values({ schoolId: ctx.school.id, ownerId: ctx.user.id, title: c.title, description: c.description, provider: c.source.provider, ref: c.source.ref, subjectId: c.subjectId, wholeSchool: c.wholeSchool, libraryVideoId: v.libraryVideoId ?? null }).returning({ id: s.videoLessons.id });
    if (c.classIds.length) await tx.insert(s.videoLessonClasses).values(c.classIds.map((streamId) => ({ videoId: row.id, streamId })));
    return row.id;
  });
  await audit(ctx, "video.add", "video_lesson", id, { provider: c.source.provider, classes: c.classIds.length, wholeSchool: c.wholeSchool, ...(v.libraryVideoId ? { library: v.libraryVideoId } : {}) });
  return id;
}

export async function updateVideo(ctx: Ctx, id: string, v: Input & { archived?: boolean }) {
  assertUse(ctx);
  const row = await db.query.videoLessons.findFirst({ where: and(eq(s.videoLessons.id, id), eq(s.videoLessons.schoolId, ctx.school.id)) });
  if (!row) throw new UserError("Video not found.");
  if (!mayEdit(ctx, row)) throw new Forbidden("Only the teacher who added it, or an admin, changes this video.");
  const c = await checked(ctx, { ...v, libraryVideoId: row.libraryVideoId });
  await db.transaction(async (tx) => {
    await tx.update(s.videoLessons).set({ title: c.title, description: c.description, provider: c.source.provider, ref: c.source.ref, subjectId: c.subjectId, wholeSchool: c.wholeSchool, archived: v.archived ?? row.archived, updatedAt: new Date() }).where(eq(s.videoLessons.id, id));
    await tx.delete(s.videoLessonClasses).where(eq(s.videoLessonClasses.videoId, id));
    if (c.classIds.length) await tx.insert(s.videoLessonClasses).values(c.classIds.map((streamId) => ({ videoId: id, streamId })));
  });
  await audit(ctx, "video.update", "video_lesson", id, { archived: v.archived ?? row.archived });
}

export async function deleteVideo(ctx: Ctx, id: string) {
  assertUse(ctx);
  const row = await db.query.videoLessons.findFirst({ where: and(eq(s.videoLessons.id, id), eq(s.videoLessons.schoolId, ctx.school.id)) });
  if (!row) throw new UserError("Video not found.");
  if (!mayEdit(ctx, row)) throw new Forbidden("Only the teacher who added it, or an admin, deletes this video.");
  await db.delete(s.videoLessons).where(eq(s.videoLessons.id, id));
  await audit(ctx, "video.delete", "video_lesson", id, { title: row.title });
}

/** Records how far the person has watched. Only goes up; "done" marks it watched. */
export async function recordWatch(ctx: Ctx, id: string, v: { progress?: number; done?: boolean }) {
  const video = await getVideo(ctx, id);
  const prev = await db.query.videoViews.findFirst({ where: and(eq(s.videoViews.videoId, video.id), eq(s.videoViews.userId, ctx.user.id)) });
  const progress = v.done ? 100 : nextProgress(prev?.progress ?? 0, v.progress ?? 0);
  const watchedAt = prev?.watchedAt ?? (v.done || progress >= WATCHED_AT ? new Date() : null);
  if (prev) await db.update(s.videoViews).set({ progress, watchedAt, lastAt: new Date() }).where(and(eq(s.videoViews.videoId, video.id), eq(s.videoViews.userId, ctx.user.id)));
  else await db.insert(s.videoViews).values({ videoId: video.id, userId: ctx.user.id, progress, watchedAt });
  return { progress, state: viewState({ progress, watchedAt }) };
}

/** For the teacher: every student in the video's classes and how far they got. */
export async function videoReport(ctx: Ctx, id: string) {
  assertUse(ctx);
  const row = await db.query.videoLessons.findFirst({ where: and(eq(s.videoLessons.id, id), eq(s.videoLessons.schoolId, ctx.school.id)) });
  if (!row) throw new UserError("Video not found.");
  if (!mayEdit(ctx, row) && !isTeacher(ctx)) throw new Forbidden("Only staff see who watched.");
  const year = await activeYear(ctx.school.id);
  const cls = await classesOf([id]);
  const allowed = isAdmin(ctx) || row.ownerId === ctx.user.id ? new Set(cls.map((c) => c.streamId)) : new Set((await assignableClasses(ctx)).map((c) => c.id));
  const streams = cls.filter((c) => allowed.has(c.streamId));
  const kids = year && streams.length ? await db.select({ userId: s.students.userId, first: s.students.firstName, last: s.students.lastName, stream: s.enrolments.streamId }).from(s.enrolments)
    .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId)).where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), inArray(s.enrolments.streamId, streams.map((c) => c.streamId)), isNotNull(s.students.userId))) : [];
  const views = kids.length ? await db.select().from(s.videoViews).where(and(eq(s.videoViews.videoId, id), inArray(s.videoViews.userId, kids.map((k) => k.userId!)))) : [];
  const rows = kids.map((k) => { const v = views.find((x) => x.userId === k.userId); return { userId: k.userId!, name: `${k.first} ${k.last}`, className: (() => { const c = streams.find((x) => x.streamId === k.stream)!; return `${c.level} ${c.name}`; })(), progress: v?.progress ?? 0, state: viewState(v), lastAt: v?.lastAt ?? null }; })
    .sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
  return { rows, watched: rows.filter((r) => r.state === "watched").length, started: rows.filter((r) => r.state === "started").length, total: rows.length };
}
