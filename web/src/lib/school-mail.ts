import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { notify } from "./notifications";
import { chatGraph } from "./chat";
import { sealFor, unsealFor } from "./totp";
import { activeYear } from "./queries";
import { bodyRefusal, planRecipients, snippet, subjectRefusal, type Folder } from "./mail-rules";

/* School mail inside EDUCOM (C-EDU-089), shared by the mail screens and the API. Who may write to whom follows the
   same safeguarding rules as chat: staff with staff, teachers with the students and parents of classes they teach,
   students with classmates, and the school's admins with everyone. */

export const mayUseMail = (ctx: Ctx) => ["announce.view", "portal", "learning.study", "hr.self"].some((p) => ctx.perms.has(p as never));
function assertUse(ctx: Ctx) { if (!mayUseMail(ctx)) throw new Forbidden("School mail isn't part of your account."); }
const seal = (t: string) => sealFor("mail", t);
const open = (t: string) => { try { return unsealFor("mail", t); } catch { return "[message can't be read]"; } };

/** The people this person may write to, and the classes they may write to as a group. */
export async function mailContacts(ctx: Ctx) {
  assertUse(ctx);
  const g = await chatGraph(ctx.school.id);
  const people = [...g.people.values()].filter((p) => p.userId !== ctx.user.id && g.allowed(ctx.user.id, p.userId)).sort((a, b) => a.name.localeCompare(b.name));
  const me = g.people.get(ctx.user.id);
  const isAdmin = me?.role === "institution_admin";
  const staff = me?.role === "staff" || me?.role === "hod";
  const streams = await db.select({ id: s.streams.id, name: s.streams.name, level: s.levels.name, sort: s.levels.sortOrder }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(eq(s.streams.schoolId, ctx.school.id));
  const mine = isAdmin ? streams : staff ? streams.filter((x) => g.staffStreams(ctx.user.id).has(x.id)) : [];
  return { people, classes: mine.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)).map((x) => ({ id: x.id, name: `${x.level} ${x.name}` })), graph: g };
}

/** Everyone in a class (students, or their parents), for a group message. */
async function classMembers(ctx: Ctx, streamId: string, who: "students" | "parents") {
  const year = await activeYear(ctx.school.id);
  if (!year) return [];
  const kids = await db.select({ studentId: s.students.id, userId: s.students.userId }).from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.streamId, streamId), eq(s.enrolments.status, "active"), eq(s.students.schoolId, ctx.school.id)));
  if (who === "students") return kids.map((k) => k.userId).filter((x): x is string => !!x);
  if (!kids.length) return [];
  const g = await db.select({ u: s.guardians.userId }).from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(inArray(s.studentGuardians.studentId, kids.map((k) => k.studentId)), isNotNull(s.guardians.userId)));
  return [...new Set(g.map((x) => x.u!))];
}

type Send = { to: string[]; cc: string[]; classes?: { streamId: string; who: "students" | "parents" }[]; subject: string; body: string; replyToId?: string | null; draftId?: string | null };

async function resolve(ctx: Ctx, v: Send) {
  const { classes, graph } = await mailContacts(ctx);
  let to = [...v.to];
  for (const c of v.classes ?? []) {
    if (!classes.some((x) => x.id === c.streamId)) throw new UserError("You can only write to classes you teach.");
    to = to.concat(await classMembers(ctx, c.streamId, c.who));
  }
  if ((v.classes?.length ?? 0) > 0 && to.length === v.to.length) throw new UserError("Nobody in that class has an EDUCOM account yet.");
  const plan = planRecipients({ sender: ctx.user.id, to, cc: v.cc, allowed: (id) => graph.allowed(ctx.user.id, id) });
  if (!plan.ok) throw new UserError(plan.error);
  return { plan, graph };
}

async function threadOf(ctx: Ctx, replyToId: string | null | undefined) {
  if (!replyToId) return { threadId: null as string | null, replyToId: null as string | null };
  const m = await readable(ctx, replyToId);
  return { threadId: m.threadId ?? m.id, replyToId: m.id };
}

export async function sendMail(ctx: Ctx, v: Send) {
  assertUse(ctx);
  const sr = subjectRefusal(v.subject), br = bodyRefusal(v.body);
  if (sr || br) throw new UserError(sr ?? br!);
  const { plan, graph } = await resolve(ctx, v);
  const minorInvolved = [...plan.to, ...plan.cc, ctx.user.id].some((u) => graph.minors.has(u));
  const subject = await moderate(ctx, "mail", v.subject.trim(), { minor: minorInvolved });
  const body = await moderate(ctx, "mail", v.body, { minor: minorInvolved });
  const t = await threadOf(ctx, v.replyToId);
  const id = await db.transaction(async (tx) => {
    let msgId = v.draftId ?? null;
    if (msgId) {
      const [u] = await tx.update(s.mailMessages).set({ subject, body: seal(body), sentAt: new Date(), draftTo: null, threadId: t.threadId, replyToId: t.replyToId, updatedAt: new Date() })
        .where(and(eq(s.mailMessages.id, msgId), eq(s.mailMessages.senderId, ctx.user.id), isNull(s.mailMessages.sentAt))).returning({ id: s.mailMessages.id });
      if (!u) throw new UserError("That draft was already sent or removed.");
    } else {
      const [m] = await tx.insert(s.mailMessages).values({ schoolId: ctx.school.id, senderId: ctx.user.id, subject, body: seal(body), sentAt: new Date(), threadId: t.threadId, replyToId: t.replyToId }).returning({ id: s.mailMessages.id });
      msgId = m.id;
    }
    await tx.insert(s.mailRecipients).values([...plan.to.map((u) => ({ messageId: msgId!, userId: u, kind: "to" })), ...plan.cc.map((u) => ({ messageId: msgId!, userId: u, kind: "cc" }))]);
    return msgId!;
  });
  await audit(ctx, "mail.send", "mail_message", id, { to: plan.to.length, cc: plan.cc.length });
  await Promise.all([...plan.to, ...plan.cc].map((u) => notify(u, { kind: "school", title: `Mail from ${ctx.user.name}`, body: snippet(subject, 80), href: `/mail/${id}` })));
  return id;
}

/** Saves a draft (new or existing). Drafts aren't screened or checked for recipients until they're sent. */
export async function saveDraft(ctx: Ctx, v: { id?: string | null; to: string[]; cc: string[]; subject: string; body: string; replyToId?: string | null }) {
  assertUse(ctx);
  if (v.subject.length > 200 || v.body.length > 20_000) throw new UserError(subjectRefusal(v.subject) ?? bodyRefusal(v.body) ?? "Too long.");
  const t = await threadOf(ctx, v.replyToId);
  const draftTo = { to: [...new Set(v.to)].slice(0, 200), cc: [...new Set(v.cc)].slice(0, 200) };
  if (v.id) {
    const [u] = await db.update(s.mailMessages).set({ subject: v.subject, body: seal(v.body), draftTo, threadId: t.threadId, replyToId: t.replyToId, updatedAt: new Date() })
      .where(and(eq(s.mailMessages.id, v.id), eq(s.mailMessages.senderId, ctx.user.id), isNull(s.mailMessages.sentAt))).returning({ id: s.mailMessages.id });
    if (!u) throw new UserError("Draft not found.");
    return u.id;
  }
  const [m] = await db.insert(s.mailMessages).values({ schoolId: ctx.school.id, senderId: ctx.user.id, subject: v.subject, body: seal(v.body), draftTo, threadId: t.threadId, replyToId: t.replyToId }).returning({ id: s.mailMessages.id });
  return m.id;
}

export async function deleteDraft(ctx: Ctx, id: string) {
  assertUse(ctx);
  const r = await db.delete(s.mailMessages).where(and(eq(s.mailMessages.id, id), eq(s.mailMessages.senderId, ctx.user.id), isNull(s.mailMessages.sentAt))).returning({ id: s.mailMessages.id });
  if (!r.length) throw new UserError("Draft not found.");
}

/** A message this person may read: one they sent (or drafted) or one sent to them. */
async function readable(ctx: Ctx, id: string) {
  assertUse(ctx);
  const m = await db.query.mailMessages.findFirst({ where: and(eq(s.mailMessages.id, id), eq(s.mailMessages.schoolId, ctx.school.id)) });
  if (!m) throw new UserError("Message not found.");
  if (m.senderId === ctx.user.id && !m.senderGone) return m;
  if (!m.sentAt) throw new UserError("Message not found.");
  const r = await db.query.mailRecipients.findFirst({ where: and(eq(s.mailRecipients.messageId, id), eq(s.mailRecipients.userId, ctx.user.id), eq(s.mailRecipients.gone, false)) });
  if (!r) throw new UserError("Message not found.");
  return m;
}

const names = async (ids: string[]) => new Map((ids.length ? await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, [...new Set(ids)])) : []).map((x) => [x.id, x.name]));

export async function listMail(ctx: Ctx, folder: Folder, q?: string) {
  assertUse(ctx);
  const me = ctx.user.id;
  let rows: { id: string; senderId: string; subject: string; body: string; sentAt: Date | null; updatedAt: Date; readAt: Date | null; draftTo: { to: string[]; cc: string[] } | null }[];
  if (folder === "sent" || folder === "drafts" || folder === "trash") {
    const own = await db.select().from(s.mailMessages).where(and(eq(s.mailMessages.schoolId, ctx.school.id), eq(s.mailMessages.senderId, me), eq(s.mailMessages.senderGone, false),
      folder === "drafts" ? isNull(s.mailMessages.sentAt) : and(isNotNull(s.mailMessages.sentAt), eq(s.mailMessages.senderFolder, folder === "sent" ? "sent" : "trash")))).orderBy(desc(s.mailMessages.updatedAt)).limit(300);
    rows = own.map((m) => ({ ...m, readAt: m.updatedAt, draftTo: m.draftTo ?? null }));
  } else rows = [];
  if (folder === "inbox" || folder === "archive" || folder === "trash") {
    const got = await db.select({ m: s.mailMessages, r: s.mailRecipients }).from(s.mailRecipients).innerJoin(s.mailMessages, eq(s.mailMessages.id, s.mailRecipients.messageId))
      .where(and(eq(s.mailRecipients.userId, me), eq(s.mailRecipients.folder, folder), eq(s.mailRecipients.gone, false), eq(s.mailMessages.schoolId, ctx.school.id), isNotNull(s.mailMessages.sentAt)))
      .orderBy(desc(s.mailMessages.sentAt)).limit(300);
    rows = rows.concat(got.map(({ m, r }) => ({ ...m, readAt: r.readAt, draftTo: null })));
  }
  const recips = rows.length ? await db.select({ messageId: s.mailRecipients.messageId, userId: s.mailRecipients.userId }).from(s.mailRecipients).where(inArray(s.mailRecipients.messageId, rows.map((r) => r.id))) : [];
  const nm = await names([...rows.map((r) => r.senderId), ...recips.map((r) => r.userId), ...rows.flatMap((r) => r.draftTo?.to ?? [])]);
  let out = rows.map((r) => {
    const body = open(r.body);
    const toIds = r.draftTo ? r.draftTo.to : recips.filter((x) => x.messageId === r.id).map((x) => x.userId);
    const to = toIds.map((u) => nm.get(u) ?? "Someone"), from = nm.get(r.senderId) ?? "Someone";
    return { id: r.id, from, fromId: r.senderId, to, subject: r.subject, snippet: snippet(body), at: r.sentAt ?? r.updatedAt, unread: r.senderId !== me && !r.readAt, mine: r.senderId === me, hay: `${r.subject} ${body} ${from} ${to.join(" ")}`.toLowerCase() };
  });
  if (q?.trim()) { const k = q.trim().toLowerCase(); out = out.filter((x) => x.hay.includes(k)); }
  return out.sort((a, b) => b.at.getTime() - a.at.getTime()).map((x) => ({ id: x.id, from: x.from, fromId: x.fromId, to: x.to, subject: x.subject, snippet: x.snippet, at: x.at, unread: x.unread, mine: x.mine }));
}

export async function unreadCount(ctx: Ctx) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(s.mailRecipients).innerJoin(s.mailMessages, eq(s.mailMessages.id, s.mailRecipients.messageId))
    .where(and(eq(s.mailRecipients.userId, ctx.user.id), eq(s.mailRecipients.folder, "inbox"), eq(s.mailRecipients.gone, false), isNull(s.mailRecipients.readAt), eq(s.mailMessages.schoolId, ctx.school.id)));
  return r?.n ?? 0;
}

/** One message with its conversation (what this person may see of it), marking it read. */
export async function getMail(ctx: Ctx, id: string) {
  const m = await readable(ctx, id);
  const threadId = m.threadId ?? m.id;
  const all = await db.select().from(s.mailMessages).where(and(eq(s.mailMessages.schoolId, ctx.school.id), isNotNull(s.mailMessages.sentAt), or(eq(s.mailMessages.id, threadId), eq(s.mailMessages.threadId, threadId)))).orderBy(s.mailMessages.sentAt);
  const recips = all.length ? await db.select().from(s.mailRecipients).where(inArray(s.mailRecipients.messageId, all.map((x) => x.id))) : [];
  const visible = all.filter((x) => (x.senderId === ctx.user.id && !x.senderGone) || recips.some((r) => r.messageId === x.id && r.userId === ctx.user.id && !r.gone));
  if (!m.sentAt) visible.push(m);
  const nm = await names([...visible.map((x) => x.senderId), ...recips.map((r) => r.userId), ...(m.draftTo ? [...m.draftTo.to, ...m.draftTo.cc] : [])]);
  const mine = recips.find((r) => r.messageId === m.id && r.userId === ctx.user.id);
  if (mine && !mine.readAt) await db.update(s.mailRecipients).set({ readAt: new Date() }).where(eq(s.mailRecipients.id, mine.id));
  return {
    id: m.id, threadId, subject: m.subject, draft: !m.sentAt, draftTo: m.draftTo ?? null, replyToId: m.replyToId,
    folder: (m.senderId === ctx.user.id ? (m.sentAt ? m.senderFolder : "drafts") : mine?.folder ?? "inbox") as Folder,
    messages: visible.map((x) => ({
      id: x.id, fromId: x.senderId, from: nm.get(x.senderId) ?? "Someone", at: x.sentAt ?? x.updatedAt, subject: x.subject, body: open(x.body),
      to: recips.filter((r) => r.messageId === x.id && r.kind === "to").map((r) => ({ id: r.userId, name: nm.get(r.userId) ?? "Someone" })),
      cc: recips.filter((r) => r.messageId === x.id && r.kind === "cc").map((r) => ({ id: r.userId, name: nm.get(r.userId) ?? "Someone" })),
    })),
    names: Object.fromEntries(nm),
  };
}

export async function moveMail(ctx: Ctx, id: string, folder: "inbox" | "archive" | "trash" | "sent" | "gone") {
  const m = await readable(ctx, id);
  if (!m.sentAt) throw new UserError("Delete a draft instead of moving it.");
  if (m.senderId === ctx.user.id) {
    const r = await db.query.mailRecipients.findFirst({ where: and(eq(s.mailRecipients.messageId, id), eq(s.mailRecipients.userId, ctx.user.id)) });
    if (!r) {
      if (!["sent", "trash", "gone"].includes(folder)) throw new UserError("Your sent mail can go to the bin or back to Sent.");
      await db.update(s.mailMessages).set(folder === "gone" ? { senderGone: true } : { senderFolder: folder }).where(eq(s.mailMessages.id, id));
      return;
    }
  }
  if (folder === "sent") throw new UserError("Only mail you sent goes back to Sent.");
  await db.update(s.mailRecipients).set(folder === "gone" ? { gone: true } : { folder }).where(and(eq(s.mailRecipients.messageId, id), eq(s.mailRecipients.userId, ctx.user.id)));
}

export async function markMail(ctx: Ctx, id: string, read: boolean) {
  await readable(ctx, id);
  await db.update(s.mailRecipients).set({ readAt: read ? new Date() : null }).where(and(eq(s.mailRecipients.messageId, id), eq(s.mailRecipients.userId, ctx.user.id)));
}
