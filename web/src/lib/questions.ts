import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, ne, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { Forbidden, inApiCall, type Ctx } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { isMinor, myEnrolment } from "./learning";
import { notifyMany, schoolPeople } from "./notify-events";
import { MAX_AN_HOUR, MAX_OPEN, askRefusal, bodyRefusal, seatOf, sessionRefusal, statusAfter, type HelpKind, type HelpStatus, type Seat } from "./question-rules";

/* Questions and feedback (C-EDU-115), shared by the pages and the developer API. A question or a session goes from a student to a
   teacher of their class; feedback goes from anyone at the school to its admins. Admins and safeguarding leads can read questions
   on the screens (never through the API), and each such look is written to the audit log. */

const UUID = /^[0-9a-f-]{36}$/i;
const me = (ctx: Ctx) => ({ id: ctx.user.id, admin: ctx.perms.has("settings.manage"), safeguarding: ctx.perms.has("safeguarding.manage") });
export const mayAsk = (ctx: Ctx) => ctx.perms.has("learning.study");
export const mayGiveFeedback = (ctx: Ctx) => ctx.perms.has("portal") || ctx.perms.has("hr.self");
export const mayOversee = (ctx: Ctx) => (me(ctx).admin || me(ctx).safeguarding) && !inApiCall();
function assertUse(ctx: Ctx) { if (!mayAsk(ctx) && !mayGiveFeedback(ctx) && !me(ctx).admin && !me(ctx).safeguarding) throw new Forbidden("Questions and feedback are for people at the school."); }

/** The teachers of the signed-in student's class this year, with the subjects each teaches it. */
export async function myTeachers(ctx: Ctx) {
  const en = mayAsk(ctx) ? await myEnrolment(ctx) : null;
  if (!en) return [];
  const rows = await db.select({ userId: s.users.id, name: s.users.name, subjectId: s.subjects.id, subject: s.subjects.name }).from(s.teachingAssignments)
    .innerJoin(s.memberships, eq(s.memberships.id, s.teachingAssignments.membershipId)).innerJoin(s.users, eq(s.users.id, s.memberships.userId)).innerJoin(s.subjects, eq(s.subjects.id, s.teachingAssignments.subjectId))
    .where(and(eq(s.teachingAssignments.streamId, en.streamId), eq(s.memberships.schoolId, ctx.school.id), ne(s.users.id, ctx.user.id))).orderBy(asc(s.subjects.name), asc(s.users.name));
  return rows;
}

export type Box = "mine" | "to_me" | "all";
/** Requests I sent, those waiting on me (feedback included for admins), or every question at the school for those who watch over it. */
export async function listRequests(ctx: Ctx, box: Box, status?: HelpStatus) {
  assertUse(ctx);
  if (box === "all" && !mayOversee(ctx)) throw new Forbidden("Only the school's admins and safeguarding leads see every question.");
  const r = s.helpRequests, who = me(ctx);
  const rows = await db.select().from(r).where(and(eq(r.schoolId, ctx.school.id), status ? eq(r.status, status) : undefined,
    box === "mine" ? eq(r.userId, ctx.user.id) : box === "to_me" ? or(eq(r.toUserId, ctx.user.id), who.admin ? and(eq(r.kind, "feedback"), isNull(r.toUserId), ne(r.userId, ctx.user.id)) : undefined) : who.admin ? undefined : ne(r.kind, "feedback")))
    .orderBy(desc(r.updatedAt)).limit(100);
  return shown(rows);
}
async function shown(rows: (typeof s.helpRequests.$inferSelect)[]) {
  const people = [...new Set(rows.flatMap((x) => [x.userId, x.toUserId]).filter((x): x is string => !!x))], subs = [...new Set(rows.map((x) => x.subjectId).filter((x): x is string => !!x))];
  const [names, subjects] = await Promise.all([
    people.length ? db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, people)) : [],
    subs.length ? db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(inArray(s.subjects.id, subs)) : [],
  ]);
  const n = new Map(names.map((x) => [x.id, x.name])), sb = new Map(subjects.map((x) => [x.id, x.name]));
  return rows.map((x) => ({ ...x, from: n.get(x.userId) ?? "", to: x.toUserId ? (n.get(x.toUserId) ?? "") : null, subject: x.subjectId ? (sb.get(x.subjectId) ?? null) : null }));
}

async function find(ctx: Ctx, id: string) {
  assertUse(ctx);
  const row = UUID.test(id) ? await db.query.helpRequests.findFirst({ where: and(eq(s.helpRequests.id, id), eq(s.helpRequests.schoolId, ctx.school.id)) }) : undefined;
  const seat: Seat = row ? seatOf(row, me(ctx)) : null;
  if (!row || !seat || (seat === "overseer" && !mayOversee(ctx))) throw new UserError("That question isn't there, or it isn't yours to read.");
  return { row, seat };
}
async function party(ctx: Ctx, id: string) {
  const { row, seat } = await find(ctx, id);
  if (seat === "overseer") throw new Forbidden("You can read this, but only the two people in it write here.");
  return { row, seat: seat as "asker" | "answerer" };
}

export async function requestView(ctx: Ctx, id: string) {
  const { row, seat } = await find(ctx, id);
  if (seat === "overseer") await audit(ctx, "question.read", "help_request", row.id);
  const [messages, [r]] = await Promise.all([
    db.select({ id: s.helpMessages.id, userId: s.helpMessages.userId, name: s.users.name, body: s.helpMessages.body, createdAt: s.helpMessages.createdAt }).from(s.helpMessages)
      .innerJoin(s.users, eq(s.users.id, s.helpMessages.userId)).where(eq(s.helpMessages.requestId, row.id)).orderBy(asc(s.helpMessages.createdAt)).limit(500),
    shown([row]),
  ]);
  return { ...r, seat, messages: messages.map((m) => ({ ...m, mine: m.userId === ctx.user.id })) };
}

/** Everything a person writes here goes through the content filter; a worrying message opens a safeguarding case. */
async function clean(ctx: Ctx, text: string) {
  const st = await db.query.students.findFirst({ where: and(eq(s.students.userId, ctx.user.id), eq(s.students.schoolId, ctx.school.id)), columns: { id: true, dateOfBirth: true } });
  return moderate(ctx, "question", text.trim(), { minor: st ? isMinor(st.dateOfBirth) : false, studentId: st?.id });
}
async function notTooFast(ctx: Ctx) {
  const [{ n }] = await db.select({ n: count() }).from(s.helpMessages).where(and(eq(s.helpMessages.userId, ctx.user.id), gt(s.helpMessages.createdAt, new Date(Date.now() - 3_600_000))));
  if (n >= MAX_AN_HOUR) throw new UserError("That's a lot of messages in one hour. Try again a little later.");
}

export async function askHelp(ctx: Ctx, v: { kind: string; title: string; body: string; toUserId?: string; subjectId?: string }) {
  const bad = askRefusal(v);
  if (bad) throw new UserError(bad);
  const kind = v.kind as HelpKind;
  let to: string | null = null, subjectId: string | null = null;
  if (kind === "feedback") {
    if (!mayGiveFeedback(ctx)) throw new Forbidden("Questions and feedback are for people at the school.");
  } else {
    if (!mayAsk(ctx)) throw new Forbidden("Only students ask a teacher here.");
    const t = (await myTeachers(ctx)).find((x) => x.userId === v.toUserId && (!v.subjectId || x.subjectId === v.subjectId));
    if (!t) throw new UserError("Choose one of your class's teachers.");
    to = t.userId; subjectId = t.subjectId;
  }
  const [{ n }] = await db.select({ n: count() }).from(s.helpRequests).where(and(eq(s.helpRequests.userId, ctx.user.id), eq(s.helpRequests.schoolId, ctx.school.id), ne(s.helpRequests.status, "closed")));
  if (n >= MAX_OPEN) throw new UserError(`You have ${MAX_OPEN} open already. Close one that is settled first.`);
  await notTooFast(ctx);
  const title = await clean(ctx, v.title), body = await clean(ctx, v.body);
  const id = await db.transaction(async (tx) => {
    const [r] = await tx.insert(s.helpRequests).values({ schoolId: ctx.school.id, kind, userId: ctx.user.id, toUserId: to, subjectId, title }).returning({ id: s.helpRequests.id });
    await tx.insert(s.helpMessages).values({ requestId: r.id, userId: ctx.user.id, body });
    return r.id;
  });
  await audit(ctx, "question.ask", "help_request", id, { kind });
  // The notice carries no text of the message: a phone on a desk can be read by anyone.
  await notifyMany(to ? [to] : await schoolPeople(ctx.school.id, ["institution_admin"]), {
    kind: "school", ...(to ? { topic: "learning" as const } : {}), title: kind === "feedback" ? "New feedback for the school" : kind === "session" ? `${ctx.user.name} asks for a session` : `${ctx.user.name} has a question for you`, href: `/questions/${id}`,
  }, { except: ctx.user.id });
  return id;
}

const other = async (ctx: Ctx, row: { schoolId: string; kind: string; userId: string; toUserId: string | null }, seat: "asker" | "answerer") => (seat === "answerer" ? [row.userId] : row.toUserId ? [row.toUserId] : schoolPeople(row.schoolId, ["institution_admin"]));

export async function replyHelp(ctx: Ctx, id: string, text: string) {
  const { row, seat } = await party(ctx, id);
  if (row.status === "closed") throw new UserError("This one is closed. Start a new one if you still need help.");
  const bad = bodyRefusal(text);
  if (bad) throw new UserError(bad);
  await notTooFast(ctx);
  const body = await clean(ctx, text);
  await db.transaction(async (tx) => {
    await tx.insert(s.helpMessages).values({ requestId: row.id, userId: ctx.user.id, body });
    await tx.update(s.helpRequests).set({ status: statusAfter(seat), updatedAt: new Date() }).where(eq(s.helpRequests.id, row.id));
  });
  await notifyMany(await other(ctx, row, seat), { kind: "school", topic: "learning", title: seat === "answerer" ? `${ctx.user.name} answered you` : `${ctx.user.name} wrote back`, href: `/questions/${row.id}` }, { except: ctx.user.id, skipIfUnreadSameHref: true });
}

/** The teacher sets when and where to meet, or changes it. */
export async function setSession(ctx: Ctx, id: string, at: Date, place: string) {
  const { row, seat } = await party(ctx, id);
  if (seat !== "answerer" || row.kind === "feedback") throw new Forbidden("Only the teacher sets the time.");
  if (row.status === "closed") throw new UserError("This one is closed. Start a new one if you still need help.");
  const bad = sessionRefusal(at, new Date());
  if (bad) throw new UserError(bad);
  if (!place.trim() || place.length > 120) throw new UserError("Say where you'll meet, in up to 120 characters.");
  await db.update(s.helpRequests).set({ sessionAt: at, sessionPlace: await clean(ctx, place), status: "answered", updatedAt: new Date() }).where(eq(s.helpRequests.id, row.id));
  await audit(ctx, "question.session", "help_request", row.id);
  await notifyMany([row.userId], { kind: "school", topic: "learning", title: `${ctx.user.name} set a time for your session`, href: `/questions/${row.id}` }, { except: ctx.user.id });
}

export async function closeHelp(ctx: Ctx, id: string) {
  const { row } = await party(ctx, id);
  if (row.status === "closed") return;
  await db.update(s.helpRequests).set({ status: "closed", updatedAt: new Date() }).where(eq(s.helpRequests.id, row.id));
  await audit(ctx, "question.close", "help_request", row.id);
}
