import "server-only";
import { and, countDistinct, desc, eq, gt, inArray, isNotNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { covers, priceFor, scopeRefusal, type Scope } from "./library-rules";

type Ctx = { user: { id: string }; school: { id: string } };

export async function planOf(schoolId: string, sellerId: string) {
  const p = await db.query.creatorPlans.findFirst({ where: and(eq(s.creatorPlans.schoolId, schoolId), eq(s.creatorPlans.sellerId, sellerId)) });
  return p ? { ...p, monthlyPrice: Number(p.monthlyPrice), seatPrice: p.seatPrice == null ? null : Number(p.seatPrice) } : null;
}

/** The departments and roles this person holds in the school. */
export async function viewerOf(ctx: Ctx) {
  const ms = await db.select({ role: s.memberships.role, department: s.memberships.department }).from(s.memberships).where(and(eq(s.memberships.userId, ctx.user.id), eq(s.memberships.schoolId, ctx.school.id)));
  return {
    id: ctx.user.id, inSchool: ms.length > 0,
    departments: [...new Set(ms.filter((m) => m.department && (m.role === "staff" || m.role === "hod")).map((m) => m.department!))],
    hodDepartment: ms.find((m) => m.role === "hod" && m.department)?.department ?? null,
    isAdmin: ms.some((m) => m.role === "institution_admin"),
  };
}

/** Live subscriptions to a creator in this school, newest first. */
export async function subsFor(schoolId: string, creatorId: string) {
  return db.select().from(s.librarySubs).where(and(eq(s.librarySubs.schoolId, schoolId), eq(s.librarySubs.creatorId, creatorId), gt(s.librarySubs.endsAt, new Date()))).orderBy(desc(s.librarySubs.endsAt));
}

export async function coveringSub(ctx: Ctx, creatorId: string, now = new Date()) {
  const v = await viewerOf(ctx);
  return (await subsFor(ctx.school.id, creatorId)).find((x) => covers(x, v, now)) ?? null;
}

/** How many people a group subscription would cover today. */
export async function seatsFor(schoolId: string, scope: Scope, department: string | null): Promise<number> {
  if (scope === "person") return 1;
  const where = scope === "school" ? eq(s.memberships.schoolId, schoolId)
    : and(eq(s.memberships.schoolId, schoolId), eq(s.memberships.department, department ?? ""), inArray(s.memberships.role, ["staff", "hod"]), isNotNull(s.memberships.department));
  const [{ n }] = await db.select({ n: countDistinct(s.memberships.userId) }).from(s.memberships).where(where);
  return n;
}

/** Everything a viewer sees of one seller's library (the screen and the API use the same). null when the seller isn't in the school. */
export async function libraryView(ctx: Ctx & { perms: { has(p: "market.manage"): boolean } }, creatorId: string, ratings: string[], age: number | null) {
  const member = await db.query.memberships.findFirst({ where: and(eq(s.memberships.userId, creatorId), eq(s.memberships.schoolId, ctx.school.id)) });
  if (!member) return null;
  const creator = (await db.query.users.findFirst({ where: eq(s.users.id, creatorId), columns: { name: true } }))!;
  const [plan, v, sub] = await Promise.all([planOf(ctx.school.id, creatorId), viewerOf(ctx), coveringSub(ctx, creatorId)]);
  const own = creatorId === ctx.user.id, manage = ctx.perms.has("market.manage");
  const items = await db.select().from(s.listings).where(and(eq(s.listings.schoolId, ctx.school.id), eq(s.listings.sellerId, creatorId), eq(s.listings.kind, "digital"), eq(s.listings.status, "live"), inArray(s.listings.ageRating, ratings))).orderBy(desc(s.listings.createdAt));
  const offers: { scope: Scope; seats: number; price: number }[] = [];
  if (plan?.active && !own) for (const scope of ["person", "department", "school"] as Scope[]) {
    if (scopeRefusal({ scope, age, isHod: !!v.hodDepartment, department: v.hodDepartment, isAdmin: v.isAdmin, seatPrice: plan.seatPrice, self: false })) continue;
    const seats = await seatsFor(ctx.school.id, scope, scope === "department" ? v.hodDepartment : null);
    const price = priceFor(scope, plan, seats);
    if (price != null) offers.push({ scope, seats, price });
  }
  return { creatorName: creator.name, plan, sub, own, manage, canRead: own || manage || !!sub, items, offers, subs: own || manage ? await subsFor(ctx.school.id, creatorId) : [] };
}
