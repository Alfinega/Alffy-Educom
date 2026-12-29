import "server-only";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { activeYear, myStudents, visibleStreamIds } from "./queries";
import { familyOf, notifyMany } from "./notify-events";
import { categoryFor, competitionRefusal, type CompetitionInput, type EntryStatus, type Kind } from "./competition-rules";

/* School competitions (C-EDU-113, C-EDU-119), shared by the pages, the Excel team list and the developer API. */

const UUID = /^[0-9a-f-]{36}$/i;
const isAdmin = (ctx: Ctx) => ctx.perms.has("settings.manage");
const teaches = (ctx: Ctx) => ctx.perms.has("learning.teach");
const isFamily = (ctx: Ctx) => ctx.perms.has("portal") || ctx.perms.has("learning.study");
function assertUse(ctx: Ctx) { if (!teaches(ctx) && !isFamily(ctx)) throw new Forbidden("Competitions are for teachers, students and parents."); }
type Row = typeof s.competitions.$inferSelect;
export const mayManage = (ctx: Ctx, c: { createdBy: string | null }) => teaches(ctx) && (c.createdBy === ctx.user.id || isAdmin(ctx));

async function rowOf(ctx: Ctx, id: string): Promise<Row> {
  assertUse(ctx);
  const c = UUID.test(id) ? await db.query.competitions.findFirst({ where: and(eq(s.competitions.id, id), eq(s.competitions.schoolId, ctx.school.id)) }) : undefined;
  if (!c) throw new UserError("That competition isn't there any more.");
  return c;
}
async function managed(ctx: Ctx, id: string) {
  const c = await rowOf(ctx, id);
  if (!mayManage(ctx, c)) throw new Forbidden("Only the teacher who added it, or an admin, changes this competition.");
  return c;
}

/** The learners a family member sees their own entries for. */
const ownKids = async (ctx: Ctx) => (isFamily(ctx) ? await myStudents(ctx.school.id, ctx.user.id) : []);

export async function listCompetitions(ctx: Ctx) {
  assertUse(ctx);
  const [rows, kids, teams] = await Promise.all([
    db.select().from(s.competitions).where(eq(s.competitions.schoolId, ctx.school.id)).orderBy(desc(s.competitions.createdAt)).limit(200),
    ownKids(ctx),
    db.select({ id: s.competitionEntries.competitionId, n: count() }).from(s.competitionEntries).where(and(eq(s.competitionEntries.schoolId, ctx.school.id), sql`${s.competitionEntries.status} <> 'withdrawn'`)).groupBy(s.competitionEntries.competitionId),
  ]);
  const mine = kids.length ? await db.select({ id: s.competitionEntries.competitionId, studentId: s.competitionEntries.studentId }).from(s.competitionEntries).where(and(eq(s.competitionEntries.schoolId, ctx.school.id), inArray(s.competitionEntries.studentId, kids.map((k) => k.id)))) : [];
  const n = new Map(teams.map((x) => [x.id, x.n]));
  return rows.map((c) => ({
    ...c, manage: mayManage(ctx, c), team: teaches(ctx) ? (n.get(c.id) ?? 0) : null,
    mine: kids.filter((k) => mine.some((m) => m.id === c.id && m.studentId === k.id)).map((k) => k.firstName),
  }));
}

/**
 * One competition with the entries this person may see: the one who runs it (or an admin) sees the whole team with fees;
 * another teacher sees learners of classes they teach and those they added; a family sees its own.
 */
export async function competitionView(ctx: Ctx, id: string) {
  const c = await rowOf(ctx, id);
  const manage = mayManage(ctx, c);
  const [year, visible, kids] = await Promise.all([activeYear(ctx.school.id), teaches(ctx) && !manage ? visibleStreamIds(ctx) : null, ownKids(ctx)]);
  const rows = await db.select({ e: s.competitionEntries, first: s.students.firstName, last: s.students.lastName, streamId: s.enrolments.streamId, stream: s.streams.name, level: s.levels.name })
    .from(s.competitionEntries).innerJoin(s.students, eq(s.students.id, s.competitionEntries.studentId))
    .leftJoin(s.enrolments, and(eq(s.enrolments.studentId, s.students.id), eq(s.enrolments.yearId, year?.id ?? "00000000-0000-0000-0000-000000000000"), eq(s.enrolments.status, "active")))
    .leftJoin(s.streams, eq(s.streams.id, s.enrolments.streamId)).leftJoin(s.levels, eq(s.levels.id, s.streams.levelId))
    .where(eq(s.competitionEntries.competitionId, c.id)).orderBy(asc(s.students.lastName), asc(s.students.firstName));
  const kid = new Set(kids.map((k) => k.id));
  const seen = manage ? rows : rows.filter((r) => kid.has(r.e.studentId) || (teaches(ctx) && (r.e.addedBy === ctx.user.id || !visible || (r.streamId && visible.includes(r.streamId)))));
  return {
    ...c, manage, mayAdd: teaches(ctx) && !c.closedAt, team: teaches(ctx) ? rows.filter((r) => r.e.status !== "withdrawn").length : null,
    entries: seen.map((r) => ({
      id: r.e.id, studentId: r.e.studentId, name: `${r.first} ${r.last}`, className: r.level ? `${r.level} ${r.stream}` : "", category: r.e.category, stage: Math.min(r.e.stage, c.stages.length - 1),
      status: r.e.status, result: r.e.result, own: kid.has(r.e.studentId), mayRemove: manage || (r.e.addedBy === ctx.user.id && !c.closedAt),
      // Whether a fee came in is between the family and whoever runs the competition.
      feeReceived: manage || kid.has(r.e.studentId) ? !!r.e.feeReceivedAt : null,
    })),
  };
}
export type CompetitionView = Awaited<ReturnType<typeof competitionView>>;

async function clean(ctx: Ctx, v: CompetitionInput) {
  const bad = competitionRefusal(v);
  if (bad) throw new UserError(bad);
  const m = async (x: string) => (x.trim() ? moderate(ctx, "competition", x.trim()) : "");
  const [name, organiser, details] = [await m(v.name), await m(v.organiser), await m(v.details)];
  // One pass over the short names, one a line, so a long form isn't ten checks.
  const short = (await m([...v.stages.map((x) => x.name.trim().replace(/\s+/g, " ")), ...v.categories].join("\n"))).split("\n");
  return { kind: v.kind as Kind, name, organiser, details, stages: v.stages.map((x, i) => ({ name: short[i], startsOn: x.startsOn, endsOn: x.endsOn })), categories: short.slice(v.stages.length), fee: v.fee };
}

export async function createCompetition(ctx: Ctx, v: CompetitionInput) {
  if (!teaches(ctx)) throw new Forbidden("Only teachers add competitions.");
  const [row] = await db.insert(s.competitions).values({ schoolId: ctx.school.id, createdBy: ctx.user.id, ...(await clean(ctx, v)) }).returning({ id: s.competitions.id });
  await audit(ctx, "competition.create", "competition", row.id, { kind: v.kind, stages: v.stages.length, categories: v.categories.length });
  return row.id;
}

export async function updateCompetition(ctx: Ctx, id: string, v: Omit<CompetitionInput, "kind"> & { kind?: string }) {
  const c = await managed(ctx, id);
  const next = await clean(ctx, { ...v, kind: v.kind || c.kind });
  const entries = await db.select({ stage: s.competitionEntries.stage, category: s.competitionEntries.category }).from(s.competitionEntries).where(eq(s.competitionEntries.competitionId, c.id));
  if (entries.some((e) => e.stage >= next.stages.length)) throw new UserError("Learners have already reached a stage you took out. Move them back first.");
  const lost = entries.find((e) => e.category && !next.categories.includes(e.category));
  if (lost) throw new UserError(`Learners are entered in ${lost.category}. Keep that category, or change theirs first.`);
  await db.update(s.competitions).set(next).where(eq(s.competitions.id, c.id));
  await audit(ctx, "competition.update", "competition", c.id);
}

/** Closed: no more learners join. Results can still be written, and it can be opened again. */
export async function setCompetitionClosed(ctx: Ctx, id: string, closed: boolean) {
  const c = await managed(ctx, id);
  await db.update(s.competitions).set({ closedAt: closed ? new Date() : null }).where(eq(s.competitions.id, c.id));
  await audit(ctx, closed ? "competition.close" : "competition.open", "competition", c.id);
}

/** Learners enrolled this year in the classes this teacher sees, for the picker. */
export async function pickable(ctx: Ctx, competitionId: string, streamId: string) {
  if (!teaches(ctx)) return [];
  const [year, visible, taken] = await Promise.all([activeYear(ctx.school.id), visibleStreamIds(ctx),
    db.select({ id: s.competitionEntries.studentId }).from(s.competitionEntries).where(and(eq(s.competitionEntries.competitionId, competitionId), eq(s.competitionEntries.schoolId, ctx.school.id)))]);
  if (!year || !UUID.test(streamId) || (visible && !visible.includes(streamId))) return [];
  const has = new Set(taken.map((x) => x.id));
  return (await db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName }).from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.streamId, streamId), eq(s.enrolments.status, "active"), eq(s.students.schoolId, ctx.school.id))).orderBy(asc(s.students.lastName), asc(s.students.firstName)))
    .map((x) => ({ id: x.id, name: `${x.first} ${x.last}`, taken: has.has(x.id) }));
}

export async function addEntries(ctx: Ctx, id: string, studentIds: string[], wanted: string) {
  if (!teaches(ctx)) throw new Forbidden("Only teachers choose the team.");
  const c = await rowOf(ctx, id);
  if (c.closedAt) throw new UserError("This competition is closed. Open it again to add learners.");
  const ids = [...new Set(studentIds)];
  if (!ids.length) throw new UserError("Tick at least one learner.");
  if (ids.length > 200) throw new UserError("Add up to 200 learners at a time.");
  const category = categoryFor(c.categories, wanted);
  if (category === null) throw new UserError("Choose one of the competition's categories.");
  const [year, visible] = await Promise.all([activeYear(ctx.school.id), visibleStreamIds(ctx)]);
  const ok = year ? await db.select({ id: s.enrolments.studentId, streamId: s.enrolments.streamId, first: s.students.firstName }).from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), eq(s.students.schoolId, ctx.school.id), inArray(s.enrolments.studentId, ids))) : [];
  if (ok.filter((x) => !visible || visible.includes(x.streamId)).length !== ids.length) throw new Forbidden("You can only add learners from classes you teach.");
  const added = await db.insert(s.competitionEntries).values(ids.map((studentId) => ({ schoolId: ctx.school.id, competitionId: c.id, studentId, category, addedBy: ctx.user.id }))).onConflictDoNothing().returning({ studentId: s.competitionEntries.studentId });
  if (added.length) await audit(ctx, "competition.add", "competition", c.id, { learners: added.length, category });
  const name = new Map(ok.map((x) => [x.id, x.first]));
  for (const a of added) await notifyMany(await familyOf([a.studentId]), { kind: "school", topic: "events", title: `${name.get(a.studentId)} is in the team for ${c.name}`, href: `/competitions/${c.id}` }, { except: ctx.user.id });
  return { added: added.length, already: ids.length - added.length };
}

export type EntryChange = { stage?: number; status?: EntryStatus; result?: string; category?: string; feeReceived?: boolean };

/** Changes ticked entries together: the stage they reached, whether they are still in, their result or the fee note. */
export async function updateEntries(ctx: Ctx, id: string, entryIds: string[], v: EntryChange) {
  const c = await managed(ctx, id);
  const ids = [...new Set(entryIds)].filter((x) => UUID.test(x));
  if (!ids.length) throw new UserError("Tick at least one learner.");
  if (v.stage !== undefined && (!Number.isInteger(v.stage) || v.stage < 0 || v.stage >= c.stages.length)) throw new UserError("Choose one of the competition's stages.");
  if (v.result !== undefined && v.result.length > 200) throw new UserError("Keep a result under 200 characters.");
  const category = v.category === undefined ? undefined : categoryFor(c.categories, v.category);
  if (category === null) throw new UserError("Choose one of the competition's categories.");
  const before = await db.select({ e: s.competitionEntries, first: s.students.firstName }).from(s.competitionEntries).innerJoin(s.students, eq(s.students.id, s.competitionEntries.studentId))
    .where(and(eq(s.competitionEntries.competitionId, c.id), inArray(s.competitionEntries.id, ids)));
  if (before.length !== ids.length) throw new UserError("Some of those learners aren't in the team any more. Reload the page.");
  const result = v.result === undefined ? undefined : v.result.trim() ? await moderate(ctx, "competition", v.result.trim()) : "";
  const set = {
    // Reaching a later stage means they are still in.
    ...(v.stage !== undefined && { stage: v.stage, status: "in" as const }), ...(v.status !== undefined && { status: v.status }), ...(category !== undefined && { category }), ...(result !== undefined && { result }),
    ...(v.feeReceived !== undefined && { feeReceivedAt: v.feeReceived ? new Date() : null, feeReceivedBy: v.feeReceived ? ctx.user.id : null }),
  };
  if (!Object.keys(set).length) throw new UserError("Choose what to change.");
  await db.update(s.competitionEntries).set(set).where(and(eq(s.competitionEntries.competitionId, c.id), inArray(s.competitionEntries.id, ids)));
  await audit(ctx, v.feeReceived !== undefined ? "competition.fee" : "competition.entries", "competition", c.id, { learners: ids.length, ...(v.stage !== undefined && { stage: c.stages[v.stage].name }), ...(v.status && { status: v.status }), ...(v.feeReceived !== undefined && { received: v.feeReceived }) });
  // Families hear good news in the app. Not going through is shown on the page, not pushed to a phone.
  for (const { e, first } of before) {
    const title = v.stage !== undefined && v.stage > e.stage ? `${first} is through to ${c.stages[v.stage].name} in ${c.name}` : result && result !== e.result ? `${first} has a result in ${c.name}` : null;
    if (title) await notifyMany(await familyOf([e.studentId]), { kind: "school", topic: "events", title, body: result ?? "", href: `/competitions/${c.id}` }, { except: ctx.user.id });
  }
  return ids.length;
}

/** Takes a learner added by mistake off the list. To keep the record, mark them as withdrawn instead. */
export async function removeEntries(ctx: Ctx, id: string, entryIds: string[]) {
  const v = await competitionView(ctx, id);
  const ids = [...new Set(entryIds)];
  if (!ids.length) throw new UserError("Tick at least one learner.");
  if (ids.some((x) => !v.entries.find((e) => e.id === x)?.mayRemove)) throw new Forbidden("You can only take out learners you added.");
  await db.delete(s.competitionEntries).where(and(eq(s.competitionEntries.competitionId, v.id), inArray(s.competitionEntries.id, ids)));
  await audit(ctx, "competition.remove", "competition", v.id, { learners: ids.length });
  return ids.length;
}
