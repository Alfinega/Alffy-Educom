"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, count, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { CHAT_NO } from "@/lib/consent-rules";
import { chatRefused } from "@/lib/consents";
import { chatGraph, sealMessage } from "@/lib/chat";
import { directKey } from "@/lib/community-rules";
import { moderate } from "@/lib/moderation";
import { activeYear } from "@/lib/queries";
import { assertFeature } from "@/lib/safety";
import { studentOf } from "@/lib/wallet";
import type { FormState } from "@/components/action-form";
import { onChatMessage } from "@/lib/notify-events";

export async function startChat(_: FormState, fd: FormData): Promise<FormState> {
  let id = "";
  const r = await attempt(async () => {
    const ctx = await requirePerm("chat.use");
    await assertFeature(ctx.school.id, "chat");
    const other = z.uuid("Choose someone").parse(fd.get("userId"));
    const g = await chatGraph(ctx.school.id);
    if (!g.allowed(ctx.user.id, other)) throw new Forbidden("You can't start a chat with this person.");
    const refused = await chatRefused(ctx.school.id, [ctx.user.id, other]);
    if (refused.has(ctx.user.id)) throw new Forbidden(CHAT_NO);
    if (refused.has(other)) throw new Forbidden("This learner's parent said no to chat and live classes.");
    const key = directKey(ctx.school.id, ctx.user.id, other);
    const existing = await db.query.conversations.findFirst({ where: eq(s.conversations.directKey, key) });
    if (existing) { id = existing.id; return; }
    const minor = g.minors.has(ctx.user.id) || g.minors.has(other);
    await db.transaction(async (tx) => {
      const [c] = await tx.insert(s.conversations).values({ schoolId: ctx.school.id, kind: "direct", directKey: key, involvesMinor: minor, createdBy: ctx.user.id }).returning();
      await tx.insert(s.conversationMembers).values([{ conversationId: c.id, userId: ctx.user.id, lastReadAt: new Date() }, { conversationId: c.id, userId: other }]);
      id = c.id;
    });
    await audit(ctx, "chat.start", "conversation", id);
  });
  if (id) redirect(`/chat/${id}`);
  return r;
}

export async function createClassGroup(_: FormState, fd: FormData): Promise<FormState> {
  let id = "";
  const r = await attempt(async () => {
    const ctx = await requirePerm("chat.use");
    await assertFeature(ctx.school.id, "chat");
    const streamId = z.uuid("Choose a class").parse(fd.get("streamId"));
    const g = await chatGraph(ctx.school.id);
    const isAdmin = ctx.roles.has("institution_admin");
    if (!isAdmin && !g.staffStreams(ctx.user.id).has(streamId)) throw new Forbidden("You can only open a group for a class you teach.");
    const key = `class:${streamId}:${ctx.user.id}`;
    const existing = await db.query.conversations.findFirst({ where: eq(s.conversations.directKey, key) });
    if (existing) { id = existing.id; return; }
    const st = await db.query.streams.findFirst({ where: and(eq(s.streams.id, streamId), eq(s.streams.schoolId, ctx.school.id)) });
    const lv = st ? await db.query.levels.findFirst({ where: eq(s.levels.id, st.levelId) }) : null;
    if (!st || !(await activeYear(ctx.school.id))) throw new UserError("Class not found.");
    const all = [...g.studentStream.entries()].filter(([, sid]) => sid === streamId).map(([u]) => u);
    const refused = await chatRefused(ctx.school.id, all); // a parent's no to chat keeps a learner out of the group (C-EDU-133)
    const kids = all.filter((u) => !refused.has(u));
    await db.transaction(async (tx) => {
      const [c] = await tx.insert(s.conversations).values({ schoolId: ctx.school.id, kind: "class", title: `${lv?.name ?? ""} ${st.name} class group`.trim(), streamId, directKey: key, involvesMinor: kids.some((k) => g.minors.has(k)), createdBy: ctx.user.id }).returning();
      await tx.insert(s.conversationMembers).values([{ conversationId: c.id, userId: ctx.user.id, lastReadAt: new Date() }, ...kids.map((u) => ({ conversationId: c.id, userId: u }))]);
      id = c.id;
    });
    await audit(ctx, "chat.class_group", "conversation", id, { members: kids.length + 1 });
  });
  if (id) redirect(`/chat/${id}`);
  return r;
}

export async function sendMessage(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("chat.use");
    await assertFeature(ctx.school.id, "chat");
    const conversationId = z.uuid().parse(fd.get("conversationId"));
    const body = z.string().trim().min(1, "Write a message").max(2000, "Keep it under 2,000 characters").parse(fd.get("body"));
    const c = await db.query.conversations.findFirst({ where: and(eq(s.conversations.id, conversationId), eq(s.conversations.schoolId, ctx.school.id)) });
    const m = c ? await db.query.conversationMembers.findFirst({ where: and(eq(s.conversationMembers.conversationId, c.id), eq(s.conversationMembers.userId, ctx.user.id)) }) : null;
    if (!c || !m) throw new Forbidden("You're not in this chat.");
    if (!m.canPost) throw new Forbidden("You can read this chat but not post in it.");
    if ((await chatRefused(ctx.school.id, [ctx.user.id])).size) throw new Forbidden(CHAT_NO);
    // Once a chat is encrypted, messages are only accepted already locked by the sender's browser.
    if (c.keyVersion !== null) throw new UserError("This chat is encrypted. Reload the page to send.");
    const [{ n }] = await db.select({ n: count() }).from(s.messages).where(and(eq(s.messages.senderId, ctx.user.id), gt(s.messages.createdAt, new Date(Date.now() - 60_000))));
    if (n >= 20) throw new UserError("You're sending messages too fast. Wait a minute.");
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const clean = await moderate(ctx, "chat", body, { minor: c.involvesMinor, studentId: st?.id });
    await db.insert(s.messages).values({ conversationId: c.id, senderId: ctx.user.id, body: sealMessage(clean) });
    await onChatMessage(ctx, c.id);
    await db.update(s.conversationMembers).set({ lastReadAt: new Date() }).where(and(eq(s.conversationMembers.conversationId, c.id), eq(s.conversationMembers.userId, ctx.user.id)));
    revalidatePath(`/chat/${c.id}`);
    return clean !== body ? "Sent. Some words or contact details were hidden." : "Sent.";
  });
}
