import "server-only";
import { breakGlassOpen } from "./safety-net-rules";
import { schoolPenaltyBlocksSignIn } from "./safety-net";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { FEATURES } from "./rbac";
import { UserError } from "./errors";
import { planModulesOff } from "./billing";
import { under13Problem } from "./consent-rules";
import { todayUG } from "./queries";

const live = () => and(isNull(s.killSwitches.liftedAt), eq(s.killSwitches.status, "active"));

/** Active kill switches that apply to a school: its own, its region's (level 1) and platform-wide ones (levels 0 and 3). */
export async function activeSwitches(schoolId: string | null) {
  const wide = and(isNull(s.killSwitches.schoolId), schoolId
    ? or(isNull(s.killSwitches.region), sql`${s.killSwitches.region} = (select country from schools where id = ${schoolId})`)
    : isNull(s.killSwitches.region));
  return db.select().from(s.killSwitches).where(and(live(), schoolId ? or(wide, eq(s.killSwitches.schoolId, schoolId)) : wide));
}

/** Throws a readable error if a feature is switched off for this school or the platform. Use where no user permission is involved (callbacks, automatic SMS). */
export async function assertFeature(schoolId: string | null, feature: keyof typeof FEATURES) {
  const hit = (await activeSwitches(schoolId)).find((k) => k.feature === feature || k.feature === "*");
  if (hit) throw new UserError(`${FEATURES[feature]?.label ?? feature} is switched off${hit.schoolId ? " for this school" : hit.region ? ` in ${hit.region}` : " on EDUCOM"} right now: ${hit.reason}`);
  // The school's plan may leave the module out (C-EDU-032).
  if (schoolId && (await planModulesOff(schoolId)).includes(feature)) throw new UserError(planRefusal(feature));
}

const liveSanction = () => and(isNull(s.userSanctions.liftedAt), or(isNull(s.userSanctions.expiresAt), gt(s.userSanctions.expiresAt, new Date())));

/** Active strikes for a user, platform-wide ones plus those for the given schools. */
export async function activeSanctions(userId: string, schoolIds?: string[]) {
  return db.select().from(s.userSanctions).where(and(eq(s.userSanctions.userId, userId), liveSanction(),
    schoolIds ? or(isNull(s.userSanctions.schoolId), schoolIds.length ? inArray(s.userSanctions.schoolId, schoolIds) : sql`false`) : undefined));
}

/** A platform lock (strike 4+) stops sign-in everywhere. Returns the message to show, or null. */
export async function loginBlock(userId: string, systemRole: string | null = null): Promise<string | null> {
  // A break-glass account opens only while BREAK_GLASS_UNTIL is set (C-EDU-055).
  const me = await db.query.users.findFirst({ where: eq(s.users.id, userId), columns: { breakGlass: true } });
  if (me?.breakGlass && !breakGlassOpen(process.env.BREAK_GLASS_UNTIL)) return "This emergency account is closed. It opens only when EDUCOM's owner sets the break-glass window.";
  // A school suspended or terminated by EDUCOM lets only its admins in (C-EDU-055).
  if (!systemRole) { const shut = await schoolPenaltyBlocksSignIn(userId); if (shut) return shut; }
  const schools = (await db.select({ id: s.memberships.schoolId }).from(s.memberships).where(eq(s.memberships.userId, userId))).map((m) => m.id);
  const locks = (await activeSanctions(userId, schools)).filter((x) => x.level >= 4).sort((a, b) => b.level - a.level);
  const lockedSchools = new Set(locks.map((x) => x.schoolId));
  // Locked platform-wide, or locked in every school they belong to.
  const lock = locks.find((x) => !x.schoolId) ?? (!systemRole && schools.length && schools.every((id) => lockedSchools.has(id)) ? locks[0] : undefined);
  if (!lock) {
    // Under-13 learners need a parent's data protection consent on record to sign in (C-EDU-034).
    const kid = await db.query.students.findFirst({ where: eq(s.students.userId, userId), columns: { dateOfBirth: true, consents: true } });
    // Worded without the learner's age, since anyone can type an email at sign-in.
    return kid && under13Problem(kid.dateOfBirth, kid.consents, todayUG()) ? "This account can't sign in until the school has a parent's consent on record. Ask the school office." : null;
  }
  const until = lock.expiresAt ? ` until ${lock.expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "";
  return `This account is ${lock.level === 5 ? "closed" : "locked"}${until}. Reason: ${lock.reason}`;
}

/** The message when a school's plan doesn't include a module. */
export const planRefusal = (feature: string) =>
  `${FEATURES[feature]?.label ?? feature} isn't part of this school's EDUCOM plan. The school admin can ask EDUCOM to move to a plan that includes it.`;
