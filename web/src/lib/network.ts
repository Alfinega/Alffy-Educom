import "server-only";
import { and, count, desc, eq, gt, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { linkState, mayRequest, normaliseSkills, STAFF_ROLES, type Link } from "./network-rules";

const NONE = "00000000-0000-0000-0000-000000000000";
type Profile = typeof s.proProfiles.$inferSelect;
export type ProfileOut = { userId: string; name: string; schools: string[]; headline: string; about: string; skills: string[]; yearsTeaching: number | null; openToMentor: boolean; listed: boolean; link: Link; connectionId?: string };

/** The schools where each person works as staff (never where they are a parent or student). */
async function staffSchools(userIds: string[]) {
  const rows = await db.selectDistinct({ userId: s.memberships.userId, name: s.schools.name }).from(s.memberships).innerJoin(s.schools, eq(s.schools.id, s.memberships.schoolId))
    .where(and(inArray(s.memberships.userId, userIds.concat(NONE)), inArray(s.memberships.role, [...STAFF_ROLES])));
  const m = new Map<string, string[]>();
  for (const r of rows) m.set(r.userId, [...(m.get(r.userId) ?? []), r.name].sort());
  return m;
}

async function pairsWith(me: string, others: string[]) {
  const ids = others.concat(NONE);
  return db.select().from(s.proConnections).where(or(and(eq(s.proConnections.requesterId, me), inArray(s.proConnections.addresseeId, ids)), and(eq(s.proConnections.addresseeId, me), inArray(s.proConnections.requesterId, ids))));
}

async function decorate(me: string, rows: (Profile & { name: string })[]): Promise<ProfileOut[]> {
  const ids = rows.map((r) => r.userId);
  const [schools, pairs] = await Promise.all([staffSchools(ids), pairsWith(me, ids)]);
  return rows.map((r) => {
    const pair = pairs.find((p) => p.requesterId === r.userId || p.addresseeId === r.userId);
    return { userId: r.userId, name: r.name, schools: schools.get(r.userId) ?? [], headline: r.headline, about: r.about, skills: r.skills, yearsTeaching: r.yearsTeaching, openToMentor: r.openToMentor, listed: r.listed, link: r.userId === me ? "none" : linkState(pair, me), connectionId: pair?.id };
  });
}

const isStaff = (uid: string | typeof s.proProfiles.userId) => sql`exists (select 1 from ${s.memberships} where ${s.memberships.userId} = ${uid} and ${s.memberships.role} in ('institution_admin','hod','staff'))`;

export async function myProfile(ctx: Ctx): Promise<ProfileOut> {
  const p = await db.query.proProfiles.findFirst({ where: eq(s.proProfiles.userId, ctx.user.id) });
  const base: Profile = p ?? { userId: ctx.user.id, headline: "", about: "", skills: [], yearsTeaching: null, openToMentor: false, listed: false, createdAt: new Date(), updatedAt: new Date() };
  return (await decorate(ctx.user.id, [{ ...base, name: ctx.user.name }]))[0];
}

export type ProfileInput = { headline: string; about: string; skills: string | string[]; yearsTeaching: number | null; openToMentor: boolean; listed: boolean };

export async function saveProfile(ctx: Ctx, input: ProfileInput) {
  const headline = input.headline.trim(), about = input.about.trim();
  if (headline.length > 120) throw new UserError("Keep the headline under 120 characters.");
  if (about.length > 1000) throw new UserError("Keep the about text under 1,000 characters.");
  if (input.yearsTeaching !== null && (!Number.isInteger(input.yearsTeaching) || input.yearsTeaching < 0 || input.yearsTeaching > 60)) throw new UserError("Years teaching must be a whole number from 0 to 60.");
  if (input.listed && headline.length < 3) throw new UserError("Add a headline before you list your profile, for example \"Physics teacher, 8 years\".");
  // The network crosses schools, so contact details are always hidden, as on the feed.
  const values = {
    headline: headline ? await moderate(ctx, "network profile", headline, { minor: true }) : "",
    about: about ? await moderate(ctx, "network profile", about, { minor: true }) : "",
    skills: normaliseSkills(input.skills), yearsTeaching: input.yearsTeaching, openToMentor: input.openToMentor, listed: input.listed, updatedAt: new Date(),
  };
  await db.insert(s.proProfiles).values({ userId: ctx.user.id, ...values }).onConflictDoUpdate({ target: s.proProfiles.userId, set: values });
  await audit(ctx, "network.profile_save", "user", ctx.user.id, { listed: input.listed });
  return values.headline !== headline || values.about !== about ? "Saved. Some words or contact details were hidden." : input.listed ? "Saved. Your profile is listed in the network." : "Saved. Your profile isn't listed, so nobody else sees it.";
}

export async function searchProfiles(ctx: Ctx, opts: { query?: string; mentorsOnly?: boolean; limit: number; offset: number }) {
  const words = (opts.query ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 6);
  const hay = sql`(${s.users.name} || ' ' || ${s.proProfiles.headline} || ' ' || array_to_string(${s.proProfiles.skills}, ' '))`;
  const where: SQL[] = [eq(s.proProfiles.listed, true), isStaff(s.proProfiles.userId)];
  for (const w of words) where.push(ilike(hay as unknown as typeof s.users.name, `%${w.replace(/[\\%_]/g, (c) => "\\" + c)}%`));
  if (opts.mentorsOnly) where.push(eq(s.proProfiles.openToMentor, true));
  const base = db.select({ p: s.proProfiles, name: s.users.name }).from(s.proProfiles).innerJoin(s.users, eq(s.users.id, s.proProfiles.userId)).where(and(...where));
  const [rows, [{ n }]] = await Promise.all([
    base.orderBy(desc(s.proProfiles.updatedAt)).limit(opts.limit).offset(opts.offset),
    db.select({ n: count() }).from(s.proProfiles).innerJoin(s.users, eq(s.users.id, s.proProfiles.userId)).where(and(...where)),
  ]);
  return { people: await decorate(ctx.user.id, rows.map((r) => ({ ...r.p, name: r.name }))), total: n };
}

/** Accepted connections and requests waiting either way. */
export async function connections(ctx: Ctx) {
  const me = ctx.user.id;
  const pairs = await db.select().from(s.proConnections).where(and(or(eq(s.proConnections.requesterId, me), eq(s.proConnections.addresseeId, me)), inArray(s.proConnections.status, ["pending", "accepted"]))).orderBy(desc(s.proConnections.createdAt));
  const other = (p: (typeof pairs)[number]) => (p.requesterId === me ? p.addresseeId : p.requesterId);
  const ids = pairs.map(other);
  const rows = ids.length ? await db.select({ uid: s.users.id, p: s.proProfiles, name: s.users.name }).from(s.users).leftJoin(s.proProfiles, eq(s.proProfiles.userId, s.users.id)).where(inArray(s.users.id, ids)) : [];
  const blank = { headline: "", about: "", skills: [] as string[], yearsTeaching: null, openToMentor: false, listed: false, createdAt: new Date(), updatedAt: new Date() };
  const people = await decorate(me, rows.map((r) => ({ ...(r.p ?? blank), userId: r.uid, name: r.name })));
  const byId = new Map(people.map((p) => [p.userId, p]));
  const out = (p: (typeof pairs)[number]) => ({ connectionId: p.id, status: p.status, note: p.note, createdAt: p.createdAt, decidedAt: p.decidedAt, person: byId.get(other(p))! });
  return {
    connected: pairs.filter((p) => p.status === "accepted").map(out),
    incoming: pairs.filter((p) => p.status === "pending" && p.addresseeId === me).map(out),
    outgoing: pairs.filter((p) => p.status === "pending" && p.requesterId === me).map(out),
  };
}

export async function requestConnection(ctx: Ctx, userId: string, note: string) {
  const me = ctx.user.id;
  if (userId === me) throw new UserError("You can't connect with yourself.");
  const mine = await db.query.proProfiles.findFirst({ where: eq(s.proProfiles.userId, me) });
  if (!mine?.listed) throw new UserError("List your own profile first, so the person can see who is asking.");
  const [target] = await db.select({ id: s.proProfiles.userId }).from(s.proProfiles).where(and(eq(s.proProfiles.userId, userId), eq(s.proProfiles.listed, true), isStaff(userId)));
  if (!target) throw new UserError("That person isn't in the network.");
  if (note.trim().length > 300) throw new UserError("Keep the note under 300 characters.");
  const [pair] = await pairsWith(me, [userId]);
  const ok = mayRequest(pair, me);
  if (!ok.ok) throw new UserError(ok.why);
  const [{ n }] = await db.select({ n: count() }).from(s.proConnections).where(and(eq(s.proConnections.requesterId, me), gt(s.proConnections.createdAt, new Date(Date.now() - 86400_000))));
  if (n >= 20) throw new UserError("That's 20 requests today. Try again tomorrow.");
  const clean = note.trim() ? await moderate(ctx, "network request", note.trim(), { minor: true }) : "";
  let id: string;
  if (pair) {
    // They asked before and this person declined; now this person asks instead.
    await db.update(s.proConnections).set({ requesterId: me, addresseeId: userId, note: clean, status: "pending", createdAt: new Date(), decidedAt: null }).where(eq(s.proConnections.id, pair.id));
    id = pair.id;
  } else {
    id = (await db.insert(s.proConnections).values({ requesterId: me, addresseeId: userId, note: clean }).returning())[0].id;
  }
  await audit(ctx, "network.request", "user", userId);
  return { id, note: "Request sent. They'll see it in their network." };
}

export async function answerConnection(ctx: Ctx, id: string, accept: boolean) {
  const [row] = await db.select().from(s.proConnections).where(and(eq(s.proConnections.id, id), eq(s.proConnections.addresseeId, ctx.user.id), eq(s.proConnections.status, "pending")));
  if (!row) throw new UserError("That request wasn't found, or it has already been answered.");
  await db.update(s.proConnections).set({ status: accept ? "accepted" : "declined", decidedAt: new Date() }).where(eq(s.proConnections.id, id));
  await audit(ctx, accept ? "network.accept" : "network.decline", "user", row.requesterId);
  return accept ? "Connected." : "Declined. They can't ask again, but you can ask them later.";
}

export async function removeConnection(ctx: Ctx, id: string) {
  const me = ctx.user.id;
  const [row] = await db.delete(s.proConnections).where(and(eq(s.proConnections.id, id), or(eq(s.proConnections.requesterId, me), eq(s.proConnections.addresseeId, me)), inArray(s.proConnections.status, ["pending", "accepted"]))).returning();
  if (!row) throw new UserError("That connection wasn't found.");
  await audit(ctx, "network.remove", "user", row.requesterId === me ? row.addresseeId : row.requesterId);
  return row.status === "accepted" ? "Connection removed." : "Request withdrawn.";
}
