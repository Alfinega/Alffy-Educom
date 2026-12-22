"use server";
import { revalidatePath } from "next/cache";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { moderate } from "@/lib/moderation";
import { assertFeature } from "@/lib/safety";
import { studentOf } from "@/lib/wallet";
import type { FormState } from "@/components/action-form";
import { flag, readField } from "@/lib/form";
import { AGE_RATINGS, ratingAllows } from "@/lib/moderation-rules";
import { assertRating, fileAppeal, setHidden, viewerAge, type ModKind } from "@/lib/moderation-queue";
import { ageOfStudent } from "@/lib/wallet";
import { extractTags, shareTarget, stricterRating } from "@/lib/social-rules";

/** Reports from this many different people hide a post or comment until the school reviews it. */
const HIDE_AFTER_REPORTS = 3;
const done = () => revalidatePath("/feed");

async function feedCtx() {
  const ctx = await requirePerm("feed.use");
  await assertFeature(ctx.school.id, "feed");
  return ctx;
}

export async function createPost(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await feedCtx();
    const body = z.string().trim().min(2, "Write something").max(3000).parse(fd.get("body"));
    const ageRating = z.enum(AGE_RATINGS).catch("all").parse(fd.get("ageRating") ?? "all");
    const [{ n }] = await db.select({ n: count() }).from(s.posts).where(and(eq(s.posts.authorId, ctx.user.id), gt(s.posts.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= 10) throw new UserError("That's 10 posts this hour. Try again later.");
    const st = await studentOf(ctx.user.id, ctx.school.id);
    if (!ratingAllows(ageRating, ageOfStudent(st))) throw new UserError("You can't post for an age group older than you.");
    // Everyone in the school can read the feed, children included, so contact details are always hidden.
    const clean = await moderate(ctx, "feed post", body, { minor: true, studentId: st?.id });
    const [p] = await db.insert(s.posts).values({ schoolId: ctx.school.id, authorId: ctx.user.id, body: clean, ageRating, tags: extractTags(clean) }).returning();
    await audit(ctx, "feed.post", "post", p.id);
    done();
    return clean !== body ? "Posted. Some words or contact details were hidden." : "Posted.";
  });
}

/** Shares a post with the school, with an optional note (C-EDU-071). A share of a share points at the original. */
export async function sharePost(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await feedCtx();
    const postId = z.uuid().parse(fd.get("postId"));
    const note = z.string().trim().max(1000).parse(fd.get("note") ?? "");
    const chosen = z.enum(AGE_RATINGS).catch("all").parse(fd.get("ageRating") ?? "all");
    const p = await db.query.posts.findFirst({ where: and(eq(s.posts.id, postId), eq(s.posts.schoolId, ctx.school.id), isNull(s.posts.hiddenAt)) });
    if (!p) throw new UserError("Post not found");
    await assertRating(ctx, p.ageRating);
    const origId = shareTarget(p);
    const orig = origId === p.id ? p : await db.query.posts.findFirst({ where: and(eq(s.posts.id, origId), eq(s.posts.schoolId, ctx.school.id), isNull(s.posts.hiddenAt)) });
    if (!orig) throw new UserError("The original post was removed, so it can't be shared.");
    await assertRating(ctx, orig.ageRating);
    if (orig.authorId === ctx.user.id) throw new UserError("You can't share your own post.");
    const again = await db.query.posts.findFirst({ where: and(eq(s.posts.sharedPostId, orig.id), eq(s.posts.authorId, ctx.user.id), isNull(s.posts.hiddenAt)) });
    if (again) throw new UserError("You've already shared this post.");
    const [{ n }] = await db.select({ n: count() }).from(s.posts).where(and(eq(s.posts.authorId, ctx.user.id), gt(s.posts.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= 10) throw new UserError("That's 10 posts this hour. Try again later.");
    const st = await studentOf(ctx.user.id, ctx.school.id);
    if (!ratingAllows(chosen, ageOfStudent(st))) throw new UserError("You can't post for an age group older than you.");
    const clean = note ? await moderate(ctx, "feed share", note, { minor: true, studentId: st?.id }) : "";
    const ageRating = stricterRating(stricterRating(chosen, orig.ageRating), p.ageRating);
    const [sh] = await db.insert(s.posts).values({ schoolId: ctx.school.id, authorId: ctx.user.id, body: clean, ageRating, sharedPostId: orig.id, tags: extractTags(clean) }).returning();
    await audit(ctx, "feed.share", "post", sh.id, { original: orig.id });
    done();
    return clean !== note ? "Shared. Some words or contact details were hidden." : "Shared.";
  });
}

/** Follows or stops following someone in this school (C-EDU-071). Nobody is told, and only the follower sees the list. */
export async function followUser(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await feedCtx();
    const userId = z.uuid().parse(fd.get("userId"));
    const follow = readField(fd, "follow", flag);
    if (userId === ctx.user.id) throw new UserError("You can't follow yourself.");
    if (!follow) {
      await db.delete(s.follows).where(and(eq(s.follows.followerId, ctx.user.id), eq(s.follows.followeeId, userId), eq(s.follows.schoolId, ctx.school.id)));
      await audit(ctx, "feed.unfollow", "user", userId);
      done();
      return "Unfollowed.";
    }
    const m = await db.query.memberships.findFirst({ where: and(eq(s.memberships.userId, userId), eq(s.memberships.schoolId, ctx.school.id)) });
    if (!m) throw new UserError("That person isn't in this school.");
    const [{ n }] = await db.select({ n: count() }).from(s.follows).where(and(eq(s.follows.followerId, ctx.user.id), gt(s.follows.createdAt, new Date(Date.now() - 86400_000))));
    if (n >= 100) throw new UserError("That's 100 follows today. Try again tomorrow.");
    await db.insert(s.follows).values({ followerId: ctx.user.id, followeeId: userId, schoolId: ctx.school.id }).onConflictDoNothing();
    await audit(ctx, "feed.follow", "user", userId);
    done();
    return "Following.";
  });
}

export async function addComment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await feedCtx();
    const postId = z.uuid().parse(fd.get("postId"));
    const body = z.string().trim().min(1, "Write a comment").max(1000).parse(fd.get("body"));
    const p = await db.query.posts.findFirst({ where: and(eq(s.posts.id, postId), eq(s.posts.schoolId, ctx.school.id), isNull(s.posts.hiddenAt)) });
    if (!p) throw new UserError("Post not found");
    await assertRating(ctx, p.ageRating);
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const clean = await moderate(ctx, "feed comment", body, { minor: true, studentId: st?.id });
    await db.insert(s.comments).values({ postId: p.id, authorId: ctx.user.id, body: clean });
    done();
    return "Comment added.";
  });
}

export async function toggleLike(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await feedCtx();
    const postId = z.uuid().parse(fd.get("postId"));
    const p = await db.query.posts.findFirst({ where: and(eq(s.posts.id, postId), eq(s.posts.schoolId, ctx.school.id)) });
    if (!p) throw new UserError("Post not found");
    await assertRating(ctx, p.ageRating);
    const del = await db.delete(s.reactions).where(and(eq(s.reactions.postId, postId), eq(s.reactions.userId, ctx.user.id))).returning();
    if (!del.length) await db.insert(s.reactions).values({ postId, userId: ctx.user.id }).onConflictDoNothing();
    done();
    return del.length ? "Unliked." : "Liked.";
  });
}

export async function report(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("feed.use", "market.use", "chat.use");
    const kind = z.enum(["post", "comment", "listing"]).parse(fd.get("kind"));
    const targetId = z.uuid().parse(fd.get("targetId"));
    const reason = z.string().trim().min(3, "Say what's wrong").max(500).parse(fd.get("reason"));
    const exists = kind === "post" ? await db.query.posts.findFirst({ where: and(eq(s.posts.id, targetId), eq(s.posts.schoolId, ctx.school.id)) })
      : kind === "comment" ? (await db.select({ id: s.comments.id, ageRating: s.posts.ageRating }).from(s.comments).innerJoin(s.posts, eq(s.posts.id, s.comments.postId)).where(and(eq(s.comments.id, targetId), eq(s.posts.schoolId, ctx.school.id))))[0]
      : await db.query.listings.findFirst({ where: and(eq(s.listings.id, targetId), eq(s.listings.schoolId, ctx.school.id)) });
    if (!exists) throw new UserError("Not found");
    if ("ageRating" in exists && !ratingAllows(exists.ageRating, await viewerAge(ctx))) throw new UserError("Not found");
    await db.insert(s.contentReports).values({ schoolId: ctx.school.id, kind, targetId, reporterId: ctx.user.id, reason }).onConflictDoNothing();
    const [{ n }] = await db.select({ n: count() }).from(s.contentReports).where(and(eq(s.contentReports.kind, kind), eq(s.contentReports.targetId, targetId), isNull(s.contentReports.resolvedAt)));
    if (n >= HIDE_AFTER_REPORTS) {
      if (kind === "post") await db.update(s.posts).set({ hiddenAt: new Date(), hideReason: "Hidden after several reports, waiting for review" }).where(and(eq(s.posts.id, targetId), isNull(s.posts.hiddenAt)));
      if (kind === "comment") await db.update(s.comments).set({ hiddenAt: new Date() }).where(and(eq(s.comments.id, targetId), isNull(s.comments.hiddenAt)));
    }
    await audit(ctx, "content.report", kind, targetId, { reason });
    done(); revalidatePath("/market");
    return "Thanks. The school will look at it.";
  });
}

/** Moderators hide or restore posts and comments, and close reports. */
export async function moderateItem(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("feed.manage");
    const kind = z.enum(["post", "comment"]).parse(fd.get("kind"));
    const targetId = z.uuid().parse(fd.get("targetId"));
    const hide = readField(fd, "hide", flag);
    const reason = hide ? z.string().trim().min(3, "Give a reason").max(300).parse(fd.get("reason") || "Hidden by the school") : null;
    await setHidden(ctx, kind, targetId, hide, reason);
    done(); revalidatePath("/moderation");
    return hide ? "Hidden." : "Restored.";
  });
}

/** The author of a post, comment or listing the school hid asks for it to be looked at again. */
export async function appealItem(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("feed.use", "market.use");
    const kind = z.enum(["post", "comment", "listing"]).parse(fd.get("kind")) as ModKind;
    const targetId = z.uuid().parse(fd.get("targetId"));
    const reason = z.string().trim().min(5, "Say why it should come back").max(1000).parse(fd.get("reason"));
    await fileAppeal(ctx, kind, targetId, reason);
    done(); revalidatePath("/market"); revalidatePath("/moderation");
    return "Appeal sent. Someone at the school will decide, and you'll get a notification.";
  });
}

export async function deleteOwnPost(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await feedCtx();
    const p = await db.query.posts.findFirst({ where: and(eq(s.posts.id, z.uuid().parse(fd.get("postId"))), eq(s.posts.schoolId, ctx.school.id)) });
    if (!p) throw new UserError("Not found");
    if (p.authorId !== ctx.user.id) throw new Forbidden();
    await db.update(s.posts).set({ hiddenAt: new Date(), hiddenBy: ctx.user.id, hideReason: "Removed by the author" }).where(eq(s.posts.id, p.id));
    done();
    return "Removed.";
  });
}

