import "server-only";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { FEATURES } from "./rbac";
import { UserError } from "./errors";

const live = () => isNull(s.killSwitches.liftedAt);

/** Active kill switches that apply to a school: its own plus platform-wide ones. */
export async function activeSwitches(schoolId: string | null) {
  return db.select().from(s.killSwitches).where(and(live(), schoolId ? or(isNull(s.killSwitches.schoolId), eq(s.killSwitches.schoolId, schoolId)) : isNull(s.killSwitches.schoolId)));
}

/** Throws a readable error if a feature is switched off for this school or the platform. Use where no user permission is involved (callbacks, automatic SMS). */
export async function assertFeature(schoolId: string | null, feature: keyof typeof FEATURES) {
  const hit = (await activeSwitches(schoolId)).find((k) => k.feature === feature || (k.feature === "*" && k.schoolId === schoolId));
  if (hit) throw new UserError(`${FEATURES[feature]?.label ?? feature} is switched off${hit.schoolId ? " for this school" : " on EDUCOM"} right now: ${hit.reason}`);
}

const liveSanction = () => and(isNull(s.userSanctions.liftedAt), or(isNull(s.userSanctions.expiresAt), gt(s.userSanctions.expiresAt, new Date())));

/** Active strikes for a user, platform-wide ones plus those for the given schools. */
export async function activeSanctions(userId: string, schoolIds?: string[]) {
  return db.select().from(s.userSanctions).where(and(eq(s.userSanctions.userId, userId), liveSanction(),
    schoolIds ? or(isNull(s.userSanctions.schoolId), schoolIds.length ? inArray(s.userSanctions.schoolId, schoolIds) : sql`false`) : undefined));
}

/** A platform lock (strike 4+) stops sign-in everywhere. Returns the message to show, or null. */
export async function loginBlock(userId: string, systemRole: string | null = null): Promise<string | null> {
  const schools = (await db.select({ id: s.memberships.schoolId }).from(s.memberships).where(eq(s.memberships.userId, userId))).map((m) => m.id);
  const locks = (await activeSanctions(userId, schools)).filter((x) => x.level >= 4).sort((a, b) => b.level - a.level);
  const lockedSchools = new Set(locks.map((x) => x.schoolId));
  // Locked platform-wide, or locked in every school they belong to.
  const lock = locks.find((x) => !x.schoolId) ?? (!systemRole && schools.length && schools.every((id) => lockedSchools.has(id)) ? locks[0] : undefined);
  if (!lock) return null;
  const until = lock.expiresAt ? ` until ${lock.expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "";
  return `This account is ${lock.level === 5 ? "closed" : "locked"}${until}. Reason: ${lock.reason}`;
}
