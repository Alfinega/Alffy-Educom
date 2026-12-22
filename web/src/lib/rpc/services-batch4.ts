import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { and, arrayContains, count, desc, eq, gt, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { AlumniService, FeedService, MarketService, PollService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { runAction } from "./bridge";
import { ratingsFor } from "../moderation-rules";
import { viewerAge } from "../moderation-queue";
import { eligible, pollState, resultsVisible, tally } from "../voting";
import { addComment, createPost, deleteOwnPost, followUser, moderateItem, report, sharePost, toggleLike } from "@/app/(app)/feed/actions";
import { following, followingIds, shareInfo, trendingFor } from "../social";
import { normaliseTag } from "../social-rules";
import { createListing, offerToSchools, promoteListing, removeListing, reviewListing, saveCrossSchool, savePromoSettings } from "@/app/(app)/market/actions";
import { PROMO_MAX_PRICE, PROMO_SLOTS, promoOffer } from "../market-promo";
import { tiersFor } from "../market-seller";
import { libraryView } from "../library";
import { LIB_MAX } from "../library-rules";
import { ageOfStudent, studentOf } from "../wallet";
import { saveCreatorPlan, subscribeLibrary } from "@/app/(app)/market/library/actions";
import { appealFields } from "./services-batch7";
import { mayReadDigital, shownTier } from "../market-tiers";
import { cancelPoll, castVote, closePoll, createPoll } from "@/app/(app)/voting/actions";
import { decideTranscript, requestTranscript, saveAlumnus } from "@/app/(app)/alumni/actions";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const NONE = "00000000-0000-0000-0000-000000000000";
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
type HC = Parameters<typeof callOf>[0];
type Perm = Parameters<ReturnType<typeof callOf>["ctx"]["perms"]["has"]>[0];
const need = (hc: HC, perms: Perm[], what: string) => {
  const { ctx } = callOf(hc);
  if (!perms.some((p) => ctx.perms.has(p))) throw invalid(`${what} isn't open to this key's owner.`);
  return ctx;
};
async function names(ids: string[]) {
  const u = ids.length ? await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, [...new Set(ids)])) : [];
  return new Map(u.map((x) => [x.id, x.name]));
}

/* ───────── Feed ───────── */

async function postsOut(ctxUser: string, schoolId: string, rows: (typeof s.posts.$inferSelect)[], manage: boolean, age: number | null) {
  const ids = rows.map((p) => p.id).concat(NONE);
  const [share, followed] = await Promise.all([shareInfo(rows, age), followingIds(ctxUser, schoolId)]);
  const [cs, likes, mine, reports] = await Promise.all([
    db.select().from(s.comments).where(and(inArray(s.comments.postId, ids), manage ? undefined : or(isNull(s.comments.hiddenAt), eq(s.comments.authorId, ctxUser)))).orderBy(s.comments.createdAt),
    db.select({ id: s.reactions.postId, n: count() }).from(s.reactions).where(inArray(s.reactions.postId, ids)).groupBy(s.reactions.postId),
    db.select({ id: s.reactions.postId }).from(s.reactions).where(and(inArray(s.reactions.postId, ids), eq(s.reactions.userId, ctxUser))),
    manage ? db.select({ id: s.contentReports.targetId, n: count() }).from(s.contentReports).where(and(eq(s.contentReports.schoolId, schoolId), eq(s.contentReports.kind, "post"), inArray(s.contentReports.targetId, ids), isNull(s.contentReports.resolvedAt))).groupBy(s.contentReports.targetId) : [],
  ]);
  const who = await names([...rows.map((p) => p.authorId), ...cs.map((c) => c.authorId)]);
  return rows.map((p) => { const o = share.original(p.sharedPostId); return {
    id: p.id, authorId: p.authorId, authorName: who.get(p.authorId) ?? "", body: p.body, ageRating: p.ageRating,
    likes: likes.find((x) => x.id === p.id)?.n ?? 0, likedByMe: mine.some((x) => x.id === p.id), hidden: !!p.hiddenAt, hideReason: opt(p.hideReason),
    openReports: reports.find((x) => x.id === p.id)?.n ?? 0, createdAt: ts(p.createdAt),
    comments: cs.filter((c) => c.postId === p.id).map((c) => ({ id: c.id, authorId: c.authorId, authorName: who.get(c.authorId) ?? "", body: c.body, hidden: !!c.hiddenAt, createdAt: ts(c.createdAt) })),
    sharedPostId: opt(p.sharedPostId), sharedPost: o ? { id: o.id, authorId: o.authorId, authorName: o.name, body: o.body, createdAt: ts(o.createdAt) } : undefined,
    tags: p.tags, shares: share.shares.get(p.id) ?? 0, authorFollowed: followed.includes(p.authorId),
  }; });
}
async function onePost(hc: HC, id: string) {
  const { ctx } = callOf(hc);
  const p = (await db.select().from(s.posts).where(and(eq(s.posts.id, id), eq(s.posts.schoolId, ctx.school.id))))[0];
  return p ? (await postsOut(ctx.user.id, ctx.school.id, [p], ctx.perms.has("feed.manage"), await viewerAge(ctx)))[0] : undefined;
}

/* ───────── Market ───────── */

async function listingsOut(rows: (typeof s.listings.$inferSelect)[], viewer: { id: string; manage: boolean; schoolId: string }) {
  const schoolIds = [...new Set(rows.map((l) => l.schoolId))];
  const [who, tierMaps, schoolNames] = await Promise.all([
    names(rows.map((l) => l.sellerId)),
    // A seller's tier is counted in the listing's own school.
    Promise.all(schoolIds.map(async (sid) => [sid, await tiersFor(sid, rows.filter((l) => l.schoolId === sid).map((l) => l.sellerId))] as const)),
    schoolIds.length ? db.select({ id: s.schools.id, name: s.schools.name }).from(s.schools).where(inArray(s.schools.id, schoolIds)) : [],
  ]);
  const tierOfRow = (l: (typeof rows)[number]) => new Map(tierMaps).get(l.schoolId)?.get(l.sellerId) ?? "new";
  return rows.map((l) => ({
    id: l.id, sellerId: l.sellerId, sellerName: who.get(l.sellerId) ?? "", title: l.title, description: l.description, category: l.category,
    price: BigInt(Math.round(Number(l.price))), quantity: l.quantity, status: l.status, ageRating: l.ageRating, sellerIsMinor: l.sellerIsMinor, reviewNote: opt(l.reviewNote), createdAt: ts(l.createdAt),
    promotedUntil: l.promotedUntil && l.promotedUntil > new Date() ? ts(l.promotedUntil) : undefined,
    kind: l.kind, sellerTier: shownTier(tierOfRow(l), viewer.id, l.sellerId, viewer.manage && l.schoolId === viewer.schoolId),
    crossSchool: l.crossSchool, schoolName: schoolNames.find((x) => x.id === l.schoolId)?.name ?? "",
    // A digital item's content is for its seller and the school's managers; buyers read it on their order.
    digitalContent: l.kind === "digital" && ((viewer.manage && l.schoolId === viewer.schoolId) || viewer.id === l.sellerId) ? opt(l.digitalContent) : undefined,
  }));
}
async function marketSettingsOut(schoolId: string) {
  const school = (await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId), columns: { settings: true } }))!;
  const offer = promoOffer(school.settings.market);
  const [{ n }] = await db.select({ n: count() }).from(s.listings).where(and(eq(s.listings.schoolId, schoolId), eq(s.listings.status, "live"), gt(s.listings.promotedUntil, new Date())));
  return { promoPrice: BigInt(offer?.promoPrice ?? 0), promoDays: offer?.promoDays ?? school.settings.market?.promoDays ?? 0, promotedNow: n, slots: PROMO_SLOTS, crossSchool: !!school.settings.market?.crossSchool };
}
const libSub = (x: typeof s.librarySubs.$inferSelect) => ({ id: x.id, scope: x.scope, department: opt(x.department), seats: x.seats, amount: BigInt(Math.round(Number(x.amount))), startsAt: ts(x.startsAt), endsAt: ts(x.endsAt) });
async function libraryOut(ctx: Parameters<typeof libraryView>[0], creatorId: string) {
  const age = ageOfStudent(await studentOf(ctx.user.id, ctx.school.id));
  const v = await libraryView(ctx, creatorId, ratingsFor(age), age);
  if (!v) throw notFound("No seller with that id in this school.");
  return {
    creatorId, creatorName: v.creatorName, open: !!v.plan?.active, monthlyPrice: BigInt(v.plan?.monthlyPrice ?? 0), seatPrice: v.plan?.seatPrice != null ? BigInt(v.plan.seatPrice) : undefined,
    coveredBy: v.sub ? libSub(v.sub) : undefined,
    items: v.items.map((l) => ({ listingId: l.id, title: l.title, description: l.description, price: BigInt(Math.round(Number(l.price))), content: v.canRead ? opt(l.digitalContent) : undefined })),
    offers: v.offers.map((o) => ({ scope: o.scope, seats: o.seats, price: BigInt(o.price) })),
    subscriptions: v.subs.map(libSub),
  };
}
const viewerOf = (ctx: { user: { id: string }; school: { id: string }; perms: { has(p: "market.manage"): boolean } }) => ({ id: ctx.user.id, schoolId: ctx.school.id, manage: ctx.perms.has("market.manage") });

/* ───────── Polls ───────── */

async function pollsOut(userId: string, rows: (typeof s.polls.$inferSelect)[]) {
  const ids = rows.map((p) => p.id).concat(NONE), now = new Date();
  const shown = rows.filter((p) => resultsVisible(p, now)).map((p) => p.id);
  const [options, voted, turnout, ballots] = await Promise.all([
    db.select().from(s.pollOptions).where(inArray(s.pollOptions.pollId, ids)).orderBy(s.pollOptions.sortOrder),
    db.select({ id: s.pollVoters.pollId }).from(s.pollVoters).where(and(inArray(s.pollVoters.pollId, ids), eq(s.pollVoters.userId, userId))),
    db.select({ id: s.pollVoters.pollId, n: count() }).from(s.pollVoters).where(inArray(s.pollVoters.pollId, ids)).groupBy(s.pollVoters.pollId),
    // Only ballots whose totals may be shown are read at all, as on the screen.
    shown.length ? db.select({ pollId: s.pollVotes.pollId, optionId: s.pollVotes.optionId }).from(s.pollVotes).where(inArray(s.pollVotes.pollId, shown)) : [],
  ]);
  return rows.map((p) => {
    const opts = options.filter((o) => o.pollId === p.id);
    const show = shown.includes(p.id);
    const t = show ? tally(opts, ballots.filter((b) => b.pollId === p.id)) : null;
    return {
      id: p.id, kind: p.kind, title: p.title, description: p.description, audience: p.audience, opensAt: ts(p.opensAt), closesAt: ts(p.closesAt), anonymous: p.anonymous,
      showResults: p.showResults, state: pollState(p, now), turnout: turnout.find((x) => x.id === p.id)?.n ?? 0, voted: voted.some((v) => v.id === p.id), resultsShown: show,
      options: opts.map((o) => { const r = t?.rows.find((x) => x.id === o.id); return { id: o.id, label: o.label, detail: o.detail, votes: r?.votes, percent: r?.pct, winner: !!r?.winner }; }),
    };
  });
}
async function myPoll(hc: HC, id: string | undefined) {
  const { ctx } = callOf(hc);
  const p = await db.query.polls.findFirst({ where: and(eq(s.polls.id, uuid(id, "poll_id", true)!), eq(s.polls.schoolId, ctx.school.id)) });
  if (!p || (!ctx.perms.has("polls.manage") && !eligible(p.audience, ctx.roles))) throw notFound("No poll with that id.");
  return { ctx, p };
}

/* ───────── Alumni ───────── */

async function alumniOut(schoolId: string, only?: string) {
  const rows = await db.select({ a: s.alumni, f: s.students.firstName, l: s.students.lastName }).from(s.alumni).innerJoin(s.students, eq(s.students.id, s.alumni.studentId))
    .where(and(eq(s.alumni.schoolId, schoolId), only ? eq(s.alumni.studentId, only) : undefined)).orderBy(desc(s.alumni.graduatedYear), s.students.lastName);
  return rows.map(({ a, f, l }) => ({ studentId: a.studentId, name: `${f} ${l}`, graduatedYear: a.graduatedYear, email: opt(a.email), phone: opt(a.phone), occupation: opt(a.occupation), contactOk: a.contactOk }));
}
async function transcriptsOut(where: SQL) {
  const rows = await db.select({ r: s.transcriptRequests, f: s.students.firstName, l: s.students.lastName }).from(s.transcriptRequests).innerJoin(s.students, eq(s.students.id, s.transcriptRequests.studentId))
    .where(where).orderBy(desc(s.transcriptRequests.createdAt));
  return rows.map(({ r, f, l }) => ({ id: r.id, studentId: r.studentId, name: `${f} ${l}`, purpose: r.purpose, status: r.status, createdAt: ts(r.createdAt), issuedAt: ts(r.issuedAt) }));
}

/** Feed, marketplace (no money), polls and alumni on the developer API (D-EDU-104, D-EDU-108). */
export function batch4Routes(r: ConnectRouter) {
  r.service(FeedService, {
    async listPosts(req, hc) {
      const ctx = need(hc, ["feed.use", "feed.manage"], "The feed"), p = page(req.page);
      const manage = ctx.perms.has("feed.manage");
      if (req.includeHidden && !manage) throw invalid("Only moderators can include hidden posts.");
      const age = await viewerAge(ctx), ratings = ratingsFor(age);
      let tag: string | null = null;
      if (req.tag !== undefined && !(tag = normaliseTag(req.tag))) throw invalid("tag must be 2 to 30 letters, digits or underscores, starting with a letter.");
      const filter = and(req.followingOnly ? inArray(s.posts.authorId, (await followingIds(ctx.user.id, ctx.school.id)).concat(NONE)) : undefined, tag ? arrayContains(s.posts.tags, [tag]) : undefined);
      const visible = manage && req.includeHidden ? undefined : or(isNull(s.posts.hiddenAt), and(eq(s.posts.authorId, ctx.user.id), or(isNull(s.posts.hiddenBy), ne(s.posts.hiddenBy, ctx.user.id))));
      const where = and(eq(s.posts.schoolId, ctx.school.id), inArray(s.posts.ageRating, ratings), visible, filter);
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.posts).where(where).orderBy(desc(s.posts.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.posts).where(where),
      ]);
      return { posts: await postsOut(ctx.user.id, ctx.school.id, rows, manage, age), page: pageInfo(p, rows.length, n) };
    },
    async createPost(req, hc) {
      const ctx = need(hc, ["feed.use"], "Posting");
      const before = new Set((await db.select({ id: s.posts.id }).from(s.posts).where(and(eq(s.posts.schoolId, ctx.school.id), eq(s.posts.authorId, ctx.user.id)))).map((x) => x.id));
      const note = await runAction(createPost, { body: req.body, ageRating: req.ageRating ?? "all" });
      const made = (await db.select({ id: s.posts.id }).from(s.posts).where(and(eq(s.posts.schoolId, ctx.school.id), eq(s.posts.authorId, ctx.user.id)))).find((x) => !before.has(x.id));
      if (!made) throw notFound("The post was saved but couldn't be read back.");
      return { post: await onePost(hc, made.id), note };
    },
    async addComment(req, hc) {
      const ctx = need(hc, ["feed.use"], "Commenting");
      const postId = uuid(req.postId, "post_id", true)!;
      const before = new Set((await db.select({ id: s.comments.id }).from(s.comments).where(and(eq(s.comments.postId, postId), eq(s.comments.authorId, ctx.user.id)))).map((x) => x.id));
      const note = await runAction(addComment, { postId, body: req.body });
      const c = (await db.select().from(s.comments).where(and(eq(s.comments.postId, postId), eq(s.comments.authorId, ctx.user.id)))).find((x) => !before.has(x.id));
      if (!c) throw notFound("The comment was saved but couldn't be read back.");
      return { comment: { id: c.id, authorId: c.authorId, authorName: ctx.user.name, body: c.body, hidden: false, createdAt: ts(c.createdAt) }, note };
    },
    async toggleLike(req, hc) {
      need(hc, ["feed.use"], "Liking");
      const postId = uuid(req.postId, "post_id", true)!;
      const note = await runAction(toggleLike, { postId });
      const [{ n }] = await db.select({ n: count() }).from(s.reactions).where(eq(s.reactions.postId, postId));
      return { liked: note === "Liked.", likes: n };
    },
    async reportContent(req, hc) {
      need(hc, ["feed.use", "market.use", "chat.use"], "Reporting");
      if (!["post", "comment", "listing"].includes(req.kind)) throw invalid("kind must be post, comment or listing.");
      return { note: await runAction(report, { kind: req.kind, targetId: uuid(req.targetId, "target_id", true), reason: req.reason }) };
    },
    async moderateContent(req, hc) {
      need(hc, ["feed.manage"], "Moderating");
      if (!["post", "comment"].includes(req.kind)) throw invalid("kind must be post or comment.");
      return { note: await runAction(moderateItem, { kind: req.kind, targetId: uuid(req.targetId, "target_id", true), hide: req.hide, reason: req.reason ?? "" }) };
    },
    async deletePost(req, hc) {
      need(hc, ["feed.use"], "The feed");
      return { note: await runAction(deleteOwnPost, { postId: uuid(req.postId, "post_id", true) }) };
    },
    async sharePost(req, hc) {
      const ctx = need(hc, ["feed.use"], "Sharing");
      const postId = uuid(req.postId, "post_id", true)!;
      const before = new Set((await db.select({ id: s.posts.id }).from(s.posts).where(and(eq(s.posts.schoolId, ctx.school.id), eq(s.posts.authorId, ctx.user.id)))).map((x) => x.id));
      const note = await runAction(sharePost, { postId, note: req.note ?? "", ageRating: req.ageRating ?? "all" });
      const made = (await db.select({ id: s.posts.id }).from(s.posts).where(and(eq(s.posts.schoolId, ctx.school.id), eq(s.posts.authorId, ctx.user.id)))).find((x) => !before.has(x.id));
      if (!made) throw notFound("The share was saved but couldn't be read back.");
      return { post: await onePost(hc, made.id), note };
    },
    async followUser(req, hc) {
      need(hc, ["feed.use"], "Following");
      const userId = uuid(req.userId, "user_id", true)!;
      const note = await runAction(followUser, { userId, follow: req.follow ? "1" : "0" });
      return { following: req.follow, note };
    },
    async listFollowing(req, hc) {
      const ctx = need(hc, ["feed.use", "feed.manage"], "The feed"), p = page(req.page);
      const all = await following(ctx.user.id, ctx.school.id);
      const rows = all.slice(p.offset, p.offset + p.limit);
      return { people: rows.map((r) => ({ userId: r.userId, name: r.name, followedAt: ts(r.followedAt) })), page: pageInfo(p, rows.length, all.length) };
    },
    async listTrendingTopics(req, hc) {
      const ctx = need(hc, ["feed.use", "feed.manage"], "The feed");
      const n = req.top ?? 8;
      if (n < 1 || n > 20) throw invalid("top must be 1 to 20.");
      return { topics: await trendingFor(ctx.school.id, await viewerAge(ctx), n) };
    },
  });

  r.service(MarketService, {
    async listListings(req, hc) {
      const ctx = need(hc, ["market.use", "market.manage"], "The marketplace"), p = page(req.page);
      const manage = ctx.perms.has("market.manage");
      const ratings = inArray(s.listings.ageRating, ratingsFor(await viewerAge(ctx)));
      if (req.otherSchools) {
        if (!ctx.school.settings.market?.crossSchool) throw invalid("This school hasn't joined selling across schools.");
        const w: SQL[] = [ne(s.listings.schoolId, ctx.school.id), eq(s.listings.crossSchool, true), eq(s.listings.status, "live"), eq(s.listings.kind, "digital"), eq(s.listings.sellerIsMinor, false), ne(s.listings.sellerId, ctx.user.id), ratings,
          sql`exists (select 1 from schools sc where sc.id = ${s.listings.schoolId} and (sc.settings->'market'->>'crossSchool')::boolean is true and sc.currency = ${ctx.school.currency})`];
        if (req.category) w.push(eq(s.listings.category, req.category));
        const [rows, [{ n }]] = await Promise.all([
          db.select().from(s.listings).where(and(...w)).orderBy(desc(s.listings.createdAt)).limit(p.limit).offset(p.offset),
          db.select({ n: count() }).from(s.listings).where(and(...w)),
        ]);
        return { listings: await listingsOut(rows, viewerOf(ctx)), page: pageInfo(p, rows.length, n) };
      }
      const where: SQL[] = [eq(s.listings.schoolId, ctx.school.id), ratings];
      if (req.status) {
        if (!["pending_review", "live", "sold_out", "removed", "rejected"].includes(req.status)) throw invalid("status must be pending_review, live, sold_out, removed or rejected.");
        where.push(eq(s.listings.status, req.status as "live"));
      }
      if (req.category) where.push(eq(s.listings.category, req.category));
      if (req.mine) where.push(eq(s.listings.sellerId, ctx.user.id));
      // Others' listings that aren't live are for the school's managers only.
      else if (!manage) where.push(or(eq(s.listings.status, "live"), eq(s.listings.sellerId, ctx.user.id))!);
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.listings).where(and(...where)).orderBy(sql`case when ${s.listings.promotedUntil} > now() then 0 else 1 end`, desc(s.listings.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.listings).where(and(...where)),
      ]);
      return { listings: await listingsOut(rows, viewerOf(ctx)), page: pageInfo(p, rows.length, n) };
    },
    async createListing(req, hc) {
      const ctx = need(hc, ["market.use"], "Selling");
      if (req.price > BigInt(Number.MAX_SAFE_INTEGER) || req.price < BigInt(0)) throw invalid("price is out of range.");
      const before = new Set((await db.select({ id: s.listings.id }).from(s.listings).where(and(eq(s.listings.schoolId, ctx.school.id), eq(s.listings.sellerId, ctx.user.id)))).map((x) => x.id));
      const kind = req.kind ?? "physical";
      if (!["physical", "digital"].includes(kind)) throw invalid("kind must be physical or digital.");
      const note = await runAction(createListing, {
        title: req.title, description: req.description, category: req.category, price: Number(req.price), quantity: kind === "digital" ? 1 : req.quantity, ageRating: req.ageRating ?? "all",
        kind, digitalContent: req.digitalContent ?? "", ...(req.ownWork ? { ownWork: "on" } : {}), ...(req.crossSchool ? { crossSchool: "on" } : {}),
      });
      const l = (await db.select().from(s.listings).where(and(eq(s.listings.schoolId, ctx.school.id), eq(s.listings.sellerId, ctx.user.id)))).find((x) => !before.has(x.id));
      if (!l) throw notFound("The listing was saved but couldn't be read back.");
      return { listing: (await listingsOut([l], viewerOf(ctx)))[0], note };
    },
    async reviewListing(req, hc) {
      const ctx = need(hc, ["market.manage"], "Reviewing listings");
      const id = uuid(req.listingId, "listing_id", true)!;
      const note = await runAction(reviewListing, { listingId: id, approve: req.approve, note: req.note ?? "" });
      const l = await db.query.listings.findFirst({ where: and(eq(s.listings.id, id), eq(s.listings.schoolId, ctx.school.id)) });
      return { listing: (await listingsOut([l!], viewerOf(ctx)))[0], note };
    },
    async removeListing(req, hc) {
      need(hc, ["market.use", "market.manage"], "The marketplace");
      return { note: await runAction(removeListing, { listingId: uuid(req.listingId, "listing_id", true), reason: req.reason ?? "" }) };
    },
    async getMarketSettings(_req, hc) {
      const ctx = need(hc, ["market.use", "market.manage"], "The marketplace");
      return { settings: await marketSettingsOut(ctx.school.id) };
    },
    async saveMarketSettings(req, hc) {
      const ctx = need(hc, ["market.manage"], "Market settings");
      if (req.promoPrice < BigInt(0) || req.promoPrice > BigInt(PROMO_MAX_PRICE)) throw invalid(`promo_price must be 0 to ${PROMO_MAX_PRICE}.`);
      let note = await runAction(savePromoSettings, { promoPrice: Number(req.promoPrice), promoDays: req.promoDays });
      if (req.crossSchool !== undefined) note += " " + await runAction(saveCrossSchool, { on: req.crossSchool ? "1" : "0" });
      return { settings: await marketSettingsOut(ctx.school.id), note };
    },
    async promoteListing(req, hc) {
      const ctx = need(hc, ["market.use"], "Promoting listings");
      const id = uuid(req.listingId, "listing_id", true)!;
      const note = await runAction(promoteListing, { listingId: id });
      const l = await db.query.listings.findFirst({ where: and(eq(s.listings.id, id), eq(s.listings.schoolId, ctx.school.id)) });
      return { listing: (await listingsOut([l!], viewerOf(ctx)))[0], note };
    },
    async getLibrary(req, hc) {
      const ctx = need(hc, ["market.use", "market.manage"], "The marketplace");
      return { library: await libraryOut(ctx, uuid(req.creatorId, "creator_id", true)!) };
    },
    async saveLibraryPlan(req, hc) {
      const ctx = need(hc, ["market.use"], "Libraries");
      if (req.monthlyPrice > BigInt(LIB_MAX) || req.monthlyPrice < BigInt(0)) throw invalid(`monthly_price must be up to ${LIB_MAX}.`);
      const note = await runAction(saveCreatorPlan, req.close ? { off: "1" } : { monthlyPrice: Number(req.monthlyPrice), ...(req.seatPrice != null ? { seatPrice: String(req.seatPrice) } : {}) });
      return { library: await libraryOut(ctx, ctx.user.id), note };
    },
    async subscribeLibrary(req, hc) {
      const ctx = need(hc, ["market.use"], "Libraries");
      const creatorId = uuid(req.creatorId, "creator_id", true)!;
      if (!["person", "department", "school"].includes(req.scope)) throw invalid("scope must be person, department or school.");
      const note = await runAction(subscribeLibrary, { creatorId, scope: req.scope, ...(req.expectPrice != null ? { expect: String(req.expectPrice) } : {}) });
      return { library: await libraryOut(ctx, creatorId), note };
    },
    async offerToSchools(req, hc) {
      const ctx = need(hc, ["market.use"], "Selling");
      const id = uuid(req.listingId, "listing_id", true)!;
      const note = await runAction(offerToSchools, { listingId: id, on: req.on ? "1" : "0" });
      const l = await db.query.listings.findFirst({ where: and(eq(s.listings.id, id), eq(s.listings.schoolId, ctx.school.id)) });
      return { listing: (await listingsOut([l!], viewerOf(ctx)))[0], note };
    },
    async listOrders(req, hc) {
      const ctx = need(hc, ["market.use", "market.manage"], "The marketplace"), p = page(req.page);
      // The school's own orders (for managers, all of them), plus the key owner's purchases from other schools (C-EDU-076).
      const mineOnly = or(eq(s.purchases.buyerId, ctx.user.id), eq(s.purchases.sellerId, ctx.user.id))!;
      const where: SQL[] = [ctx.perms.has("market.manage")
        ? or(eq(s.purchases.schoolId, ctx.school.id), and(eq(s.purchases.buyerSchoolId, ctx.school.id), eq(s.purchases.buyerId, ctx.user.id)))!
        : and(or(eq(s.purchases.schoolId, ctx.school.id), eq(s.purchases.buyerSchoolId, ctx.school.id)), mineOnly)!];
      if (req.state) where.push(eq(s.purchases.state, req.state as "PENDING"));
      const [rows, [{ n }]] = await Promise.all([
        db.select({ p: s.purchases, title: s.listings.title, kind: s.listings.kind, content: s.listings.digitalContent }).from(s.purchases).innerJoin(s.listings, eq(s.listings.id, s.purchases.listingId)).where(and(...where)).orderBy(desc(s.purchases.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.purchases).where(and(...where)),
      ]);
      return {
        orders: rows.map(({ p: o, title, kind, content }) => ({
          ...appealFields(o),
          kind, crossSchool: o.buyerSchoolId != null, digitalContent: kind === "digital" && mayReadDigital(ctx.user.id, o.sellerId, ctx.perms.has("market.manage") && o.schoolId === ctx.school.id, o.buyerId === ctx.user.id ? [o.state] : []) ? opt(content) : undefined,
          id: o.id, listingId: o.listingId, listingTitle: title, buyerId: o.buyerId, sellerId: o.sellerId, amount: BigInt(Math.round(Number(o.amount))), fee: BigInt(Math.round(Number(o.fee))),
          state: o.state, handedOverAt: ts(o.handedOverAt), disputeReason: opt(o.disputeReason), resolution: opt(o.resolution), createdAt: ts(o.createdAt),
        })),
        page: pageInfo(p, rows.length, n),
      };
    },
  });

  r.service(PollService, {
    async listPolls(req, hc) {
      const ctx = need(hc, ["polls.vote", "polls.manage"], "Polls");
      if (req.state && !["scheduled", "open", "closed", "cancelled"].includes(req.state)) throw invalid("state must be scheduled, open, closed or cancelled.");
      const all = await db.select().from(s.polls).where(eq(s.polls.schoolId, ctx.school.id)).orderBy(desc(s.polls.closesAt)).limit(200);
      const mine = ctx.perms.has("polls.manage") ? all : all.filter((p) => eligible(p.audience, ctx.roles));
      const rows = req.state ? mine.filter((p) => pollState(p) === req.state) : mine;
      return { polls: await pollsOut(ctx.user.id, rows) };
    },
    async createPoll(req, hc) {
      const ctx = need(hc, ["polls.manage"], "Setting up polls");
      if (!LOCAL.test(req.opensAt) || !LOCAL.test(req.closesAt)) throw invalid("opens_at and closes_at are Kampala times as YYYY-MM-DDTHH:MM.");
      if (req.options.some((o) => /[\n|]/.test(o.label) || /\n/.test(o.detail ?? ""))) throw invalid("A choice can't contain a line break or a | sign.");
      const before = new Set((await db.select({ id: s.polls.id }).from(s.polls).where(eq(s.polls.schoolId, ctx.school.id))).map((x) => x.id));
      const note = await runAction(createPoll, {
        kind: req.kind, title: req.title, description: req.description ?? "", audience: req.audience, opensAt: req.opensAt, closesAt: req.closesAt, showResults: req.showResults,
        options: req.options.map((o) => (o.detail ? `${o.label} | ${o.detail}` : o.label)).join("\n"), anonymous: req.anonymous,
      });
      const p = (await db.select().from(s.polls).where(eq(s.polls.schoolId, ctx.school.id))).find((x) => !before.has(x.id));
      if (!p) throw notFound("The poll was saved but couldn't be read back.");
      return { poll: (await pollsOut(ctx.user.id, [p]))[0], note };
    },
    async castVote(req, hc) {
      const { p } = await myPoll(hc, req.pollId);
      return { note: await runAction(castVote, { pollId: p.id, optionId: uuid(req.optionId, "option_id", true) }) };
    },
    async closePoll(req, hc) {
      const { ctx, p } = await myPoll(hc, req.pollId);
      const note = await runAction(closePoll, { pollId: p.id });
      return { poll: (await pollsOut(ctx.user.id, [(await db.query.polls.findFirst({ where: eq(s.polls.id, p.id) }))!]))[0], note };
    },
    async cancelPoll(req, hc) {
      const { p } = await myPoll(hc, req.pollId);
      return { note: await runAction(cancelPoll, { pollId: p.id }) };
    },
  });

  r.service(AlumniService, {
    async listAlumni(req, hc) {
      const ctx = need(hc, ["alumni.manage"], "Alumni"), p = page(req.page);
      const all = await alumniOut(ctx.school.id);
      return { alumni: all.slice(p.offset, p.offset + p.limit), page: pageInfo(p, Math.min(p.limit, Math.max(0, all.length - p.offset)), all.length) };
    },
    async saveAlumnus(req, hc) {
      const ctx = need(hc, ["alumni.manage"], "Alumni");
      const id = uuid(req.studentId, "student_id", true)!;
      const note = await runAction(saveAlumnus, { studentId: id, email: req.email ?? "", phone: req.phone ?? "", occupation: req.occupation ?? "", contactOk: req.contactOk });
      return { alumnus: (await alumniOut(ctx.school.id, id))[0], note };
    },
    async listTranscriptRequests(req, hc) {
      const ctx = need(hc, ["alumni.manage"], "Alumni");
      if (req.status && !["requested", "issued", "rejected"].includes(req.status)) throw invalid("status must be requested, issued or rejected.");
      return { requests: await transcriptsOut(and(eq(s.transcriptRequests.schoolId, ctx.school.id), req.status ? eq(s.transcriptRequests.status, req.status) : undefined)!) };
    },
    async requestTranscript(req, hc) {
      const ctx = need(hc, ["alumni.manage"], "Alumni");
      const id = uuid(req.studentId, "student_id", true)!;
      const before = new Set((await db.select({ id: s.transcriptRequests.id }).from(s.transcriptRequests).where(eq(s.transcriptRequests.studentId, id))).map((x) => x.id));
      const note = await runAction(requestTranscript, { studentId: id, purpose: req.purpose });
      const made = (await db.select({ id: s.transcriptRequests.id }).from(s.transcriptRequests).where(and(eq(s.transcriptRequests.studentId, id), eq(s.transcriptRequests.schoolId, ctx.school.id)))).find((x) => !before.has(x.id));
      if (!made) throw notFound("The request was saved but couldn't be read back.");
      return { request: (await transcriptsOut(eq(s.transcriptRequests.id, made.id)))[0], note };
    },
    async decideTranscript(req, hc) {
      const ctx = need(hc, ["alumni.manage"], "Alumni");
      const id = uuid(req.requestId, "request_id", true)!;
      if (!["issued", "rejected"].includes(req.status)) throw invalid("status must be issued or rejected.");
      const t = await db.query.transcriptRequests.findFirst({ where: and(eq(s.transcriptRequests.id, id), eq(s.transcriptRequests.schoolId, ctx.school.id)) });
      if (!t) throw notFound("No transcript request with that id.");
      if (t.status !== "requested") throw invalid(`That request is already ${t.status}.`);
      const note = await runAction(decideTranscript, { id, status: req.status });
      return { request: (await transcriptsOut(eq(s.transcriptRequests.id, id)))[0], note };
    },
  });
}
