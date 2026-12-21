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
    const [{ n }] = await db.select({ n: count() }).from(s.posts).where(and(eq(s.posts.authorId, ctx.user.id), gt(s.posts.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= 10) throw new UserError("That's 10 posts this hour. Try again later.");
    const st = await studentOf(ctx.user.id, ctx.school.id);
    // Everyone in the school can read the feed, children included, so contact details are always hidden.
    const clean = await moderate(ctx, "feed post", body, { minor: true, studentId: st?.id });
    const [p] = await db.insert(s.posts).values({ schoolId: ctx.school.id, authorId: ctx.user.id, body: clean }).returning();
    await audit(ctx, "feed.post", "post", p.id);
    done();
    return clean !== body ? "Posted. Some words or contact details were hidden." : "Posted.";
  });
}

export async function addComment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await feedCtx();
    const postId = z.uuid().parse(fd.get("postId"));
    const body = z.string().trim().min(1, "Write a comment").max(1000).parse(fd.get("body"));
    const p = await db.query.posts.findFirst({ where: and(eq(s.posts.id, postId), eq(s.posts.schoolId, ctx.school.id), isNull(s.posts.hiddenAt)) });
    if (!p) throw new UserError("Post not found");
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
      : kind === "comment" ? await db.query.comments.findFirst({ where: eq(s.comments.id, targetId) })
      : await db.query.listings.findFirst({ where: and(eq(s.listings.id, targetId), eq(s.listings.schoolId, ctx.school.id)) });
    if (!exists) throw new UserError("Not found");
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
    const reason = hide ? z.string().trim().min(3, "Give a reason").parse(fd.get("reason") || "Hidden by the school") : null;
    if (kind === "post") {
      const p = await db.query.posts.findFirst({ where: and(eq(s.posts.id, targetId), eq(s.posts.schoolId, ctx.school.id)) });
      if (!p) throw new UserError("Not found");
      await db.update(s.posts).set(hide ? { hiddenAt: new Date(), hiddenBy: ctx.user.id, hideReason: reason } : { hiddenAt: null, hiddenBy: null, hideReason: null }).where(eq(s.posts.id, p.id));
    } else {
      const c = await db.select({ id: s.comments.id }).from(s.comments).innerJoin(s.posts, eq(s.posts.id, s.comments.postId)).where(and(eq(s.comments.id, targetId), eq(s.posts.schoolId, ctx.school.id)));
      if (!c.length) throw new UserError("Not found");
      await db.update(s.comments).set({ hiddenAt: hide ? new Date() : null }).where(eq(s.comments.id, targetId));
    }
    await db.update(s.contentReports).set({ resolvedAt: new Date(), resolvedBy: ctx.user.id }).where(and(eq(s.contentReports.kind, kind), eq(s.contentReports.targetId, targetId), isNull(s.contentReports.resolvedAt)));
    await audit(ctx, hide ? "feed.hide" : "feed.restore", kind, targetId, { reason });
    done();
    return hide ? "Hidden." : "Restored.";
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

