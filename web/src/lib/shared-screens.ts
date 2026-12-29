import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { Forbidden, type Ctx } from "./auth";
import { UserError } from "./errors";
import { addDays, fromKampala, kampalaDay, kampalaTime, occurrences } from "./events";
import { currentTerm, streamLabel, streamsOf } from "./queries";
import { activeSwitches } from "./safety";
import { BOARDS, CODE_ALPHABET, CODE_LENGTH, forScreen, pollOnScreen, screenProblem, screenState, SECRET_STEP, showCode, tallyView, type Board, type ScreenInput, type TallyView } from "./screen-rules";
import { defaultTimetable, periodTime, schoolDay } from "./timetable";
import { pollState, tally, type PollState } from "./voting";

/* Shared screens (C-EDU-123): a code opens a view-only board on a classroom or hall screen until its end date.
   Everything a screen can ever show is read here, by boardOf. It names no learner, parent or member of staff. */

const hash = (x: string) => createHash("sha256").update(`educom-screen:${x}`).digest("base64url");
const admin = (ctx: Ctx) => { if (!ctx.perms.has("settings.manage")) throw new Forbidden("Only school admins manage shared screens."); };
const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const dayAfter = (day: string) => fromKampala(addDays(day, 1));

export async function listScreens(ctx: Ctx) {
  admin(ctx);
  const [rows, streams] = await Promise.all([
    db.select().from(s.sharedScreens).where(eq(s.sharedScreens.schoolId, ctx.school.id)).orderBy(desc(s.sharedScreens.createdAt)).limit(200),
    streamsOf(ctx.school.id),
  ]);
  const devices = rows.length ? await db.select({ id: s.sharedScreenDevices.id, screenId: s.sharedScreenDevices.screenId, name: s.sharedScreenDevices.name, lastSeenAt: s.sharedScreenDevices.lastSeenAt }).from(s.sharedScreenDevices)
    .where(inArray(s.sharedScreenDevices.screenId, rows.map((r) => r.id))).orderBy(asc(s.sharedScreenDevices.createdAt)) : [];
  return rows.map((r) => {
    const stream = streams.find((x) => x.id === r.streamId);
    return { id: r.id, name: r.name, streamId: r.streamId, className: stream ? streamLabel(stream) : null, boards: r.boards as Board[], pollIds: r.pollIds, codeHint: r.codeHint, state: screenState(r),
      until: kampalaDay(new Date(r.expiresAt.getTime() - 1)), maxDevices: r.maxDevices, devices: devices.filter((d) => d.screenId === r.id) };
  });
}

async function check(ctx: Ctx, v: ScreenInput) {
  const problem = screenProblem(v, kampalaDay(new Date()));
  if (problem) throw new UserError(problem);
  if (v.streamId && !(await streamsOf(ctx.school.id)).some((x) => x.id === v.streamId)) throw new UserError("Choose a class from the list.");
  if (v.pollIds.length) {
    const mine = await db.select({ id: s.polls.id }).from(s.polls).where(and(eq(s.polls.schoolId, ctx.school.id), inArray(s.polls.id, v.pollIds)));
    if (mine.length !== new Set(v.pollIds).size) throw new UserError("Choose polls from the list.");
  }
  return { name: v.name.trim(), streamId: v.streamId, boards: BOARDS.filter((b) => v.boards.includes(b)) as string[], pollIds: v.boards.includes("voting") ? [...new Set(v.pollIds)] : [], expiresAt: dayAfter(v.until), maxDevices: v.maxDevices };
}
async function own(ctx: Ctx, id: string) {
  admin(ctx);
  const r = await db.query.sharedScreens.findFirst({ where: and(eq(s.sharedScreens.id, id), eq(s.sharedScreens.schoolId, ctx.school.id)) });
  if (!r) throw new UserError("Shared screen not found.");
  return r;
}
const said = (v: { boards: string[]; streamId: string | null; expiresAt: Date; maxDevices: number; pollIds: string[] }) => ({ boards: v.boards, classId: v.streamId, until: kampalaDay(new Date(v.expiresAt.getTime() - 1)), maxDevices: v.maxDevices, ...(v.pollIds.length ? { polls: v.pollIds } : {}) });

/** Adds a screen. Its code is given back once; EDUCOM keeps only the hash. */
export async function addScreen(ctx: Ctx, input: ScreenInput) {
  admin(ctx);
  const v = await check(ctx, input), code = newCode();
  const [r] = await db.insert(s.sharedScreens).values({ schoolId: ctx.school.id, ...v, codeHash: hash(code), codeHint: code.slice(-4), createdBy: ctx.user.id }).returning({ id: s.sharedScreens.id });
  await audit(ctx, "screen.add", "shared_screen", r.id, { name: v.name, ...said(v) });
  return { id: r.id, code: showCode(code) };
}

export async function updateScreen(ctx: Ctx, id: string, input: ScreenInput) {
  const r = await own(ctx, id);
  if (r.revokedAt) throw new UserError("This screen was turned off. Give it a new code to use it again.");
  const v = await check(ctx, input);
  await db.transaction(async (tx) => {
    await tx.update(s.sharedScreens).set(v).where(eq(s.sharedScreens.id, id));
    // Fewer screens allowed than are showing: the newest ones go first.
    const all = await tx.select({ id: s.sharedScreenDevices.id }).from(s.sharedScreenDevices).where(eq(s.sharedScreenDevices.screenId, id)).orderBy(asc(s.sharedScreenDevices.createdAt));
    const over = all.slice(v.maxDevices).map((d) => d.id);
    if (over.length) await tx.delete(s.sharedScreenDevices).where(inArray(s.sharedScreenDevices.id, over));
    await audit(ctx, "screen.update", "shared_screen", id, { name: v.name, from: said(r), to: said(v), ...(over.length ? { signedOut: over.length } : {}) }, tx);
  });
}

/** A new code. The old one stops, and every screen showing this board is signed out. */
export async function newScreenCode(ctx: Ctx, id: string) {
  const r = await own(ctx, id);
  if (new Date() >= r.expiresAt) throw new UserError("Choose a later last day first.");
  const code = newCode();
  await db.transaction(async (tx) => {
    await tx.update(s.sharedScreens).set({ codeHash: hash(code), codeHint: code.slice(-4), revokedAt: null }).where(eq(s.sharedScreens.id, id));
    const gone = await tx.delete(s.sharedScreenDevices).where(eq(s.sharedScreenDevices.screenId, id)).returning({ id: s.sharedScreenDevices.id });
    await audit(ctx, "screen.code", "shared_screen", id, { name: r.name, signedOut: gone.length }, tx);
  });
  return showCode(code);
}

/** Turns a screen off at once, everywhere. */
export async function revokeScreen(ctx: Ctx, id: string) {
  const r = await own(ctx, id);
  if (r.revokedAt) return 0;
  return db.transaction(async (tx) => {
    // The hash goes too, so the old code can never open anything again.
    await tx.update(s.sharedScreens).set({ revokedAt: new Date(), codeHash: hash(randomBytes(32).toString("base64url")) }).where(eq(s.sharedScreens.id, id));
    const gone = await tx.delete(s.sharedScreenDevices).where(eq(s.sharedScreenDevices.screenId, id)).returning({ id: s.sharedScreenDevices.id });
    await audit(ctx, "screen.revoke", "shared_screen", id, { name: r.name, signedOut: gone.length }, tx);
    return gone.length;
  });
}

export async function signOutDevice(ctx: Ctx, id: string, deviceId: string) {
  const r = await own(ctx, id);
  const gone = await db.delete(s.sharedScreenDevices).where(and(eq(s.sharedScreenDevices.id, deviceId), eq(s.sharedScreenDevices.screenId, id))).returning({ name: s.sharedScreenDevices.name });
  if (!gone.length) throw new UserError("That screen is already signed out.");
  await audit(ctx, "screen.device_out", "shared_screen", id, { name: r.name, device: gone[0].name });
}

const switchedOff = async (schoolId: string, feature: string) => (await activeSwitches(schoolId)).some((k) => k.feature === feature || k.feature === "*");

/** Opens a screen with its code, on one browser. Gives back the browser's token, or why not. Says the same for a wrong, ended or revoked code. */
export async function openScreen(code: string, device: string): Promise<{ token: string } | { error: string }> {
  const wrong = { error: "That code doesn't work. Check it, or ask the school for a new one." };
  const r = await db.query.sharedScreens.findFirst({ where: eq(s.sharedScreens.codeHash, hash(code)) });
  if (!r || screenState(r) !== "on" || (await switchedOff(r.schoolId, "shared_screens"))) return wrong;
  return db.transaction(async (tx) => {
    // One at a time, so two browsers can't both take the last place.
    const [now] = await tx.select().from(s.sharedScreens).where(eq(s.sharedScreens.id, r.id)).for("update");
    if (!now || now.codeHash !== r.codeHash || screenState(now) !== "on") return wrong;
    const [{ n }] = await tx.select({ n: count() }).from(s.sharedScreenDevices).where(eq(s.sharedScreenDevices.screenId, r.id));
    if (n >= now.maxDevices) return { error: "This code is already on as many screens as the school allows. Ask the school to sign one out." };
    const token = randomBytes(32).toString("base64url");
    await tx.insert(s.sharedScreenDevices).values({ screenId: r.id, tokenHash: hash(token), name: device.slice(0, 80) });
    await audit({ user: { id: "" }, school: { id: r.schoolId } }, "screen.open", "shared_screen", r.id, { name: now.name, device: device.slice(0, 80) }, tx);
    return { token };
  });
}

/** The screen a browser's token belongs to, if it may still show. Asked on every request, so an end date or a revoke bites at once. */
export async function screenOf(token: string | undefined) {
  if (!token || token.length > 100) return null;
  const [x] = await db.select({ screen: s.sharedScreens, device: s.sharedScreenDevices, school: { id: s.schools.id, name: s.schools.name, settings: s.schools.settings } }).from(s.sharedScreenDevices)
    .innerJoin(s.sharedScreens, eq(s.sharedScreens.id, s.sharedScreenDevices.screenId)).innerJoin(s.schools, eq(s.schools.id, s.sharedScreens.schoolId))
    .where(eq(s.sharedScreenDevices.tokenHash, hash(token)));
  if (!x || screenState(x.screen) !== "on" || (await switchedOff(x.school.id, "shared_screens"))) return null;
  await db.update(s.sharedScreenDevices).set({ lastSeenAt: new Date() }).where(and(eq(s.sharedScreenDevices.id, x.device.id), lt(s.sharedScreenDevices.lastSeenAt, new Date(Date.now() - 60_000))));
  return { screen: x.screen, school: { id: x.school.id, name: x.school.name, timetable: x.school.settings.timetable ?? defaultTimetable } };
}

/** The browser itself stops showing the board. */
export async function closeScreen(token: string | undefined) {
  if (token) await db.delete(s.sharedScreenDevices).where(eq(s.sharedScreenDevices.tokenHash, hash(token)));
}

export type PollBoard = { id: string; title: string; election: boolean; secret: boolean; state: PollState; opensAt: Date; closesAt: Date; view: TallyView; options: { id: string; label: string; detail: string }[]; rows: { id: string; label: string; votes: number; pct: number; winner: boolean }[]; total: number };
export type BoardData = {
  polls: PollBoard[] | null;
  lessons: { className: string; day: number; rows: { period: number; time: string; subject: string; room: string | null }[]; now: number | null } | null;
  notices: { id: string; title: string; body: string; at: Date }[] | null;
  events: { id: string; title: string; place: string; day: string; time: string | null }[] | null;
};

/** Everything on a board, and the only reader of it: totals never voters, lessons without teachers, notices and events meant for students. */
export async function boardOf(screen: { schoolId: string; streamId: string | null; boards: string[]; pollIds: string[] }, timetable = defaultTimetable): Promise<BoardData> {
  const off = new Set((await activeSwitches(screen.schoolId)).map((k) => k.feature));
  const on = (b: Board) => screen.boards.includes(b) && !off.has("*") && !off.has(b);
  const [polls, lessons, notices, events] = await Promise.all([
    on("voting") ? pollBoards(screen.schoolId, screen.pollIds) : null,
    on("timetable") && screen.streamId ? lessonsToday(screen.schoolId, screen.streamId, timetable) : null,
    on("announcements") ? noticesFor(screen.schoolId, screen.streamId) : null,
    on("events") ? eventsFor(screen.schoolId, screen.streamId) : null,
  ]);
  return { polls, lessons, notices, events };
}

async function pollBoards(schoolId: string, picked: string[]): Promise<PollBoard[]> {
  const now = new Date();
  const all = await db.select().from(s.polls).where(and(eq(s.polls.schoolId, schoolId), isNull(s.polls.cancelledAt), picked.length ? inArray(s.polls.id, picked) : gte(s.polls.closesAt, new Date(now.getTime() - 2 * 86_400_000)))).orderBy(asc(s.polls.closesAt)).limit(40);
  const polls = all.filter((p) => pollOnScreen(p, picked, now)).slice(0, 10);
  if (!polls.length) return [];
  const options = await db.select({ id: s.pollOptions.id, pollId: s.pollOptions.pollId, label: s.pollOptions.label, detail: s.pollOptions.detail }).from(s.pollOptions).where(inArray(s.pollOptions.pollId, polls.map((p) => p.id))).orderBy(asc(s.pollOptions.sortOrder));
  return Promise.all(polls.map(async (p) => {
    const opts = options.filter((o) => o.pollId === p.id).map(({ id, label, detail }) => ({ id, label, detail }));
    const base = { id: p.id, title: p.title, election: p.kind === "election", secret: p.anonymous, state: pollState(p, now), opensAt: p.opensAt, closesAt: p.closesAt, options: opts };
    // Counts are read only when this poll's totals may be shown.
    if (tallyView(p, Infinity, now) === "hidden") return { ...base, view: "hidden" as const, rows: [], total: 0 };
    let counts: Record<string, number> = Object.fromEntries((await db.select({ id: s.pollVotes.optionId, n: count() }).from(s.pollVotes).where(eq(s.pollVotes.pollId, p.id)).groupBy(s.pollVotes.optionId)).map((r) => [r.id, r.n]));
    let total = Object.values(counts).reduce((a, b) => a + b, 0);
    const view = tallyView(p, total, now);
    if (view === "few") return { ...base, view, rows: [], total: 0 };
    if (view === "held") {
      // The shown totals are kept in one place for every screen, and move only when SECRET_STEP more ballots are in.
      await db.insert(s.pollScreenTallies).values({ pollId: p.id, total, counts }).onConflictDoUpdate({ target: s.pollScreenTallies.pollId, set: { total, counts, updatedAt: new Date() }, setWhere: sql`${s.pollScreenTallies.total} + ${SECRET_STEP} <= ${total}` });
      const [held] = await db.select().from(s.pollScreenTallies).where(eq(s.pollScreenTallies.pollId, p.id));
      counts = held.counts; total = held.total;
    }
    const r = tally(opts, Object.entries(counts).flatMap(([optionId, n]) => Array.from({ length: n }, () => ({ optionId }))));
    return { ...base, view, rows: r.rows, total };
  }));
}

async function lessonsToday(schoolId: string, streamId: string, cfg: typeof defaultTimetable) {
  const stream = (await streamsOf(schoolId)).find((x) => x.id === streamId);
  if (!stream) return null;
  const now = new Date(), day = schoolDay(kampalaDay(now)), term = await currentTerm(schoolId);
  const slots = term && day ? await db.select({ period: s.timetableSlots.period, room: s.timetableSlots.room, subject: s.subjects.name }).from(s.timetableSlots).innerJoin(s.subjects, eq(s.subjects.id, s.timetableSlots.subjectId))
    .where(and(eq(s.timetableSlots.schoolId, schoolId), eq(s.timetableSlots.termId, term.id), eq(s.timetableSlots.streamId, streamId), eq(s.timetableSlots.day, day))).orderBy(asc(s.timetableSlots.period)) : [];
  const at = kampalaTime(now), rows = slots.map((x) => ({ ...x, time: periodTime(x.period, cfg) }));
  return { className: streamLabel(stream), day, rows, now: rows.find((x) => at >= x.time && at < periodTime(x.period + 1, cfg))?.period ?? null };
}

async function noticesFor(schoolId: string, streamId: string | null) {
  const rows = await db.select({ id: s.announcements.id, title: s.announcements.title, body: s.announcements.body, audience: s.announcements.audience, streamId: s.announcements.streamId, at: s.announcements.createdAt }).from(s.announcements)
    .where(and(eq(s.announcements.schoolId, schoolId), gte(s.announcements.createdAt, new Date(Date.now() - 14 * 86_400_000)), sql`'app' = any(${s.announcements.channels})`,
      or(inArray(s.announcements.audience, ["all", "students"]), streamId ? and(eq(s.announcements.audience, "stream"), eq(s.announcements.streamId, streamId)) : undefined))).orderBy(desc(s.announcements.createdAt)).limit(5);
  return rows.filter((x) => forScreen(x, streamId)).map(({ id, title, body, at }) => ({ id, title, body: body.length > 400 ? `${body.slice(0, 400).trimEnd()}…` : body, at }));
}

async function eventsFor(schoolId: string, streamId: string | null) {
  const campus = streamId ? (await streamsOf(schoolId)).find((x) => x.id === streamId)?.campusId ?? null : null;
  const today = kampalaDay(new Date()), last = addDays(today, 14);
  const rows = await db.select().from(s.schoolEvents).where(and(eq(s.schoolEvents.schoolId, schoolId), isNull(s.schoolEvents.cancelledAt), lt(s.schoolEvents.startsAt, dayAfter(last))));
  return rows.filter((e) => forScreen(e, streamId) && (!e.campusId || !campus || e.campusId === campus))
    .flatMap((e) => occurrences({ startsAt: e.startsAt, repeat: e.repeat, repeatUntil: e.repeatUntil, cancelledAt: e.cancelledAt }, today, last).map((day) => ({ id: `${e.id}:${day}`, title: e.title, place: e.location, day, time: e.allDay ? null : kampalaTime(e.startsAt) })))
    .sort((a, b) => `${a.day}${a.time ?? ""}`.localeCompare(`${b.day}${b.time ?? ""}`)).slice(0, 8);
}
