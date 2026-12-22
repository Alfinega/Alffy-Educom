/* The school's moderation queue: hiding, restoring, appeals and age checks (C-EDU-056). */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "@/lib/audit";
import { Forbidden, type Ctx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { notify } from "@/lib/notifications";
import { ageOfStudent, studentOf } from "@/lib/wallet";
import { appealProblem, ratingAllows, ratingsFor } from "@/lib/moderation-rules";

export type ModKind = "post" | "comment" | "listing";
const PERM: Record<ModKind, "feed.manage" | "market.manage"> = { post: "feed.manage", comment: "feed.manage", listing: "market.manage" };
const WHERE: Record<ModKind, string> = { post: "/feed", comment: "/feed", listing: "/market" };
const NOUN: Record<ModKind, string> = { post: "post", comment: "comment", listing: "listing" };

/** A student's age, or null for adults (staff, parents), who see everything. */
export async function viewerAge(ctx: Ctx) {
  return ageOfStudent(await studentOf(ctx.user.id, ctx.school.id));
}
export async function allowedRatings(ctx: Ctx) {
  return ratingsFor(await viewerAge(ctx));
}
/** Refuses a student who opens something rated above their age, even by its address. */
export async function assertRating(ctx: Ctx, rating: string) {
  if (!ratingAllows(rating, await viewerAge(ctx))) throw new UserError("Not found");
}

type Item = { kind: ModKind; id: string; authorId: string; hidden: boolean; hiddenBySchool: boolean; text: string; reason: string | null };

/** Loads a post, comment or listing in this school, with who wrote it and whether the school has hidden it. */
export async function loadItem(schoolId: string, kind: ModKind, id: string): Promise<Item | null> {
  if (kind === "post") {
    const p = await db.query.posts.findFirst({ where: and(eq(s.posts.id, id), eq(s.posts.schoolId, schoolId)) });
    return p ? { kind, id, authorId: p.authorId, hidden: !!p.hiddenAt, hiddenBySchool: !!p.hiddenAt && p.hiddenBy !== p.authorId, text: p.body, reason: p.hideReason } : null;
  }
  if (kind === "comment") {
    const [c] = await db.select({ c: s.comments }).from(s.comments).innerJoin(s.posts, eq(s.posts.id, s.comments.postId)).where(and(eq(s.comments.id, id), eq(s.posts.schoolId, schoolId)));
    return c ? { kind, id, authorId: c.c.authorId, hidden: !!c.c.hiddenAt, hiddenBySchool: !!c.c.hiddenAt, text: c.c.body, reason: null } : null;
  }
  const l = await db.query.listings.findFirst({ where: and(eq(s.listings.id, id), eq(s.listings.schoolId, schoolId)) });
  const bySchool = (l?.status === "removed" || l?.status === "rejected") && !!l.reviewedBy && l.reviewedBy !== l.sellerId;
  return l ? { kind, id, authorId: l.sellerId, hidden: l.status === "removed" || l.status === "rejected", hiddenBySchool: bySchool, text: `${l.title}: ${l.description}`, reason: l.reviewNote } : null;
}

/** Hides or restores one item, closes its reports and tells the author. */
export async function setHidden(ctx: Ctx, kind: ModKind, id: string, hide: boolean, reason: string | null) {
  if (!ctx.perms.has(PERM[kind])) throw new Forbidden();
  const item = await loadItem(ctx.school.id, kind, id);
  if (!item) throw new UserError("Not found");
  const why = hide ? reason || "Hidden by the school" : null;
  if (kind === "post") await db.update(s.posts).set(hide ? { hiddenAt: new Date(), hiddenBy: ctx.user.id, hideReason: why } : { hiddenAt: null, hiddenBy: null, hideReason: null }).where(eq(s.posts.id, id));
  else if (kind === "comment") await db.update(s.comments).set({ hiddenAt: hide ? new Date() : null }).where(eq(s.comments.id, id));
  else {
    const l = (await db.query.listings.findFirst({ where: eq(s.listings.id, id) }))!;
    if (!hide && l.status !== "removed" && l.status !== "rejected") throw new UserError("That listing isn't taken down.");
    await db.update(s.listings).set(hide ? { status: "removed", reviewedBy: ctx.user.id, reviewNote: why } : { status: l.quantity > 0 ? "live" : "sold_out", reviewedBy: ctx.user.id, reviewNote: null }).where(eq(s.listings.id, id));
  }
  await db.update(s.contentReports).set({ resolvedAt: new Date(), resolvedBy: ctx.user.id }).where(and(eq(s.contentReports.kind, kind), eq(s.contentReports.targetId, id), isNull(s.contentReports.resolvedAt)));
  await audit(ctx, hide ? `${kind === "listing" ? "market" : "feed"}.hide` : `${kind === "listing" ? "market" : "feed"}.restore`, kind, id, { reason: why });
  if (item.authorId !== ctx.user.id && hide !== item.hidden) {
    await notify(item.authorId, hide
      ? { kind: "school", title: `Your ${NOUN[kind]} was hidden`, body: `${why} If you think this is wrong, you can appeal once from the page.`, href: WHERE[kind] }
      : { kind: "school", title: `Your ${NOUN[kind]} is back`, body: "The school restored it.", href: WHERE[kind] });
  }
  return item;
}

/** Closes reports without changing the item. */
export async function dismissReports(ctx: Ctx, kind: ModKind, id: string) {
  if (!ctx.perms.has(PERM[kind])) throw new Forbidden();
  const r = await db.update(s.contentReports).set({ resolvedAt: new Date(), resolvedBy: ctx.user.id })
    .where(and(eq(s.contentReports.schoolId, ctx.school.id), eq(s.contentReports.kind, kind), eq(s.contentReports.targetId, id), isNull(s.contentReports.resolvedAt))).returning({ id: s.contentReports.id });
  if (r.length) await audit(ctx, "content.dismiss", kind, id, { reports: r.length });
  return r.length;
}

/** The author asks the school to look again at something it hid. One appeal per item. */
export async function fileAppeal(ctx: Ctx, kind: ModKind, id: string, reason: string) {
  const item = await loadItem(ctx.school.id, kind, id);
  if (!item) throw new UserError("Not found");
  const existing = await db.query.moderationAppeals.findFirst({ where: and(eq(s.moderationAppeals.kind, kind), eq(s.moderationAppeals.targetId, id)) });
  const problem = appealProblem({ authorId: item.authorId, hidden: item.hiddenBySchool }, ctx.user.id, !!existing);
  if (problem) throw new UserError(problem);
  const [a] = await db.insert(s.moderationAppeals).values({ schoolId: ctx.school.id, kind, targetId: id, authorId: ctx.user.id, reason }).onConflictDoNothing().returning();
  if (!a) throw new UserError("You have already appealed this. The school will decide.");
  await audit(ctx, "content.appeal", kind, id, {});
  const admins = await db.select({ id: s.memberships.userId }).from(s.memberships).where(and(eq(s.memberships.schoolId, ctx.school.id), eq(s.memberships.role, "institution_admin")));
  for (const m of admins) if (m.id !== ctx.user.id) await notify(m.id, { kind: "approval", title: `Appeal against a hidden ${NOUN[kind]}`, body: "Someone asked the school to look again. Open the moderation queue to decide.", href: "/moderation" });
  return a;
}

/** A moderator decides an appeal: restore the item, or keep it hidden. */
export async function decideAppeal(ctx: Ctx, appealId: string, restore: boolean, note: string | null) {
  const a = await db.query.moderationAppeals.findFirst({ where: and(eq(s.moderationAppeals.id, appealId), eq(s.moderationAppeals.schoolId, ctx.school.id)) });
  if (!a || a.status !== "open") throw new UserError("That appeal was already decided.");
  const kind = a.kind as ModKind;
  if (!ctx.perms.has(PERM[kind])) throw new Forbidden();
  if (a.authorId === ctx.user.id) throw new UserError("Someone else has to decide an appeal against your own content.");
  if (restore) await setHidden(ctx, kind, a.targetId, false, null);
  await db.update(s.moderationAppeals).set({ status: restore ? "restored" : "upheld", decidedBy: ctx.user.id, decidedAt: new Date(), note }).where(eq(s.moderationAppeals.id, a.id));
  await audit(ctx, restore ? "content.appeal_restored" : "content.appeal_upheld", kind, a.targetId, { note });
  if (!restore) await notify(a.authorId, { kind: "school", title: `Your appeal about a ${NOUN[kind]} was turned down`, body: note || "The school kept it hidden.", href: WHERE[kind] });
  return a;
}

/** Appeals by this person, keyed by kind:id, so pages can show "appealed" next to each item. */
export async function myAppeals(ctx: Ctx, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await db.select().from(s.moderationAppeals).where(and(eq(s.moderationAppeals.authorId, ctx.user.id), inArray(s.moderationAppeals.targetId, ids)));
  return new Map(rows.map((r) => [`${r.kind}:${r.targetId}`, r.status]));
}
