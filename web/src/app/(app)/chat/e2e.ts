"use server";
/*
 * Encrypted chat server actions (D-EDU-029). The server never sees a passcode, an open private key, a conversation key
 * or message text for encrypted messages. It checks who may fetch what, stores the browser's output, and logs every
 * message shown to anyone outside the chat's members.
 */
import { and, asc, count, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { Forbidden, requireCtx, refuseInSupportSession, type Ctx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { CHAT_NO } from "@/lib/consent-rules";
import { chatRefused } from "@/lib/consents";
import { UserError } from "@/lib/errors";
import { openMessage } from "@/lib/chat";
import { openCase } from "@/lib/moderation";
import { onChatMessage } from "@/lib/notify-events";
import { assertFeature } from "@/lib/safety";
import { studentOf } from "@/lib/wallet";
import { isLocked, isSealed, isSpki, isWrapped, type Locked, type Wrapped } from "@/lib/e2e/crypto";
import { accessOpen, canApproveAccess } from "@/lib/e2e/rules";
import { caseConversations } from "@/lib/e2e/server";
import { presenceOf, touchSeen } from "@/lib/presence";
import { TYPING_MS, isTyping, receiptsShared, seenBy, visibleOnline } from "@/lib/presence-rules";

type R<T> = { ok: true; data: T } | { ok: false; error: string };
async function run<T>(fn: () => Promise<T>): Promise<R<T>> {
  try { return { ok: true, data: await fn() }; } catch (e) {
    if (e instanceof Forbidden || e instanceof UserError || e instanceof z.ZodError) return { ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.code === "custom" || e.issues[0]?.code === "too_small" ? e.issues[0].message : "That request wasn't understood.") : e.message };
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error(e);
    return { ok: false, error: "Something went wrong. It has been logged." };
  }
}

const isMaster = (ctx: Ctx) => ctx.user.systemRole === "system_master";
const holdsSafeguarding = (ctx: Ctx) => ctx.perms.has("safeguarding.manage");
const wrapZ = z.custom<Wrapped>(isWrapped, "bad key");
const lockedZ = z.custom<Locked>(isLocked, "bad key");
const spkiZ = z.string().refine(isSpki);

async function fp(spki: string) {
  const { fingerprint } = await import("@/lib/e2e/crypto");
  return fingerprint(spki);
}

/* ---------- Keys ---------- */

export async function keyStatus() {
  return run(async () => {
    const ctx = await requireCtx();
    const [identity, schoolKey, platform, holder] = await Promise.all([
      db.query.chatIdentities.findFirst({ where: eq(s.chatIdentities.userId, ctx.user.id) }),
      ctx.school ? db.query.safeguardingKeys.findFirst({ where: eq(s.safeguardingKeys.schoolId, ctx.school.id) }) : undefined,
      db.query.platformChatKey.findFirst({ where: eq(s.platformChatKey.id, "platform") }),
      ctx.school ? db.query.chatKeyHolders.findFirst({ where: and(eq(s.chatKeyHolders.scope, ctx.school.id), eq(s.chatKeyHolders.userId, ctx.user.id)) }) : undefined,
    ]);
    return {
      userId: ctx.user.id,
      identity: identity ? { publicKey: identity.publicKey, fingerprint: identity.fingerprint, lockedPrivate: identity.lockedPrivate } : null,
      schoolKey: schoolKey ? { publicKey: schoolKey.publicKey, fingerprint: schoolKey.fingerprint } : null,
      platformKey: platform ? { publicKey: platform.publicKey, fingerprint: platform.fingerprint } : null,
      holdsSchoolKey: !!holder && holder.identityFingerprint === identity?.fingerprint,
      canSetUpSchoolKey: holdsSafeguarding(ctx) && !schoolKey,
      canSetUpPlatformKey: isMaster(ctx) && !platform,
      supportSession: !!ctx.impersonation,
    };
  });
}

/** Saves a new identity, or replaces it after a forgotten passcode. Old wrapped copies stop working and are removed. */
export async function saveIdentity(input: { publicKey: string; lockedPrivate: Locked }) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const v = z.object({ publicKey: spkiZ, lockedPrivate: lockedZ }).parse(input);
    const fingerprint = await fp(v.publicKey);
    const old = await db.query.chatIdentities.findFirst({ where: eq(s.chatIdentities.userId, ctx.user.id) });
    await db.transaction(async (tx) => {
      if (old) {
        await tx.delete(s.conversationKeys).where(eq(s.conversationKeys.userId, ctx.user.id));
        await tx.delete(s.chatKeyHolders).where(eq(s.chatKeyHolders.userId, ctx.user.id));
        await tx.update(s.chatIdentities).set({ publicKey: v.publicKey, fingerprint, lockedPrivate: v.lockedPrivate, createdAt: new Date() }).where(eq(s.chatIdentities.userId, ctx.user.id));
      } else await tx.insert(s.chatIdentities).values({ userId: ctx.user.id, publicKey: v.publicKey, fingerprint, lockedPrivate: v.lockedPrivate });
      await audit(ctx, old ? "chat.key_reset" : "chat.key_created", "user", ctx.user.id, { fingerprint }, tx);
    });
    return { fingerprint, reset: !!old };
  });
}

async function identityOf(userId: string) {
  return db.query.chatIdentities.findFirst({ where: eq(s.chatIdentities.userId, userId) });
}

/** A System Master creates EDUCOM's platform key once, holding the first copy. */
export async function setUpPlatformKey(input: { publicKey: string; holderWrap: Wrapped }) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!isMaster(ctx)) throw new Forbidden("Only a System Master can create the platform key.");
    const v = z.object({ publicKey: spkiZ, holderWrap: wrapZ }).parse(input);
    const me = await identityOf(ctx.user.id);
    if (!me) throw new UserError("Set up your own chat passcode first.");
    const fingerprint = await fp(v.publicKey);
    await db.transaction(async (tx) => {
      const [row] = await tx.insert(s.platformChatKey).values({ id: "platform", publicKey: v.publicKey, fingerprint, createdBy: ctx.user.id }).onConflictDoNothing().returning();
      if (!row) throw new UserError("The platform key already exists.");
      await tx.insert(s.chatKeyHolders).values({ scope: "platform", userId: ctx.user.id, identityFingerprint: me.fingerprint, wrap: v.holderWrap, addedBy: ctx.user.id });
      await audit(ctx, "chat.platform_key_created", "platform_chat_key", null, { fingerprint }, tx);
    });
    return { fingerprint };
  });
}

/** A safeguarding lead (or the school admin) creates the school's safeguarding key once. */
export async function setUpSchoolKey(input: { publicKey: string; platformWrap: Wrapped; holderWrap: Wrapped }) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!ctx.school || !holdsSafeguarding(ctx)) throw new Forbidden("Only a safeguarding lead can create the school's safeguarding key.");
    const v = z.object({ publicKey: spkiZ, platformWrap: wrapZ, holderWrap: wrapZ }).parse(input);
    const [me, platform] = await Promise.all([identityOf(ctx.user.id), db.query.platformChatKey.findFirst({ where: eq(s.platformChatKey.id, "platform") })]);
    if (!me) throw new UserError("Set up your own chat passcode first.");
    if (!platform) throw new UserError("EDUCOM hasn't created its platform key yet. Encrypted chat can't start until it has.");
    const fingerprint = await fp(v.publicKey);
    const school = ctx.school;
    await db.transaction(async (tx) => {
      const [row] = await tx.insert(s.safeguardingKeys).values({ schoolId: school.id, publicKey: v.publicKey, fingerprint, platformFingerprint: platform.fingerprint, platformWrap: v.platformWrap, createdBy: ctx.user.id }).onConflictDoNothing().returning();
      if (!row) throw new UserError("This school already has a safeguarding key.");
      await tx.insert(s.chatKeyHolders).values({ scope: school.id, userId: ctx.user.id, identityFingerprint: me.fingerprint, wrap: v.holderWrap, addedBy: ctx.user.id });
      await audit(ctx, "chat.safeguarding_key_created", "school", school.id, { fingerprint }, tx);
    });
    return { fingerprint };
  });
}

/** People who could be given a copy of the key: other safeguarding leads (school) or System Masters (platform), with their public keys. */
export async function holderCandidates(scope: "school" | "platform") {
  return run(async () => {
    const ctx = await requireCtx();
    const key = z.enum(["school", "platform"]).parse(scope) === "platform" ? "platform" : ctx.school?.id;
    if (!key) throw new Forbidden();
    const mine = await db.query.chatKeyHolders.findFirst({ where: and(eq(s.chatKeyHolders.scope, key), eq(s.chatKeyHolders.userId, ctx.user.id)) });
    if (!mine) throw new Forbidden("You don't hold this key.");
    const holders = await db.select({ userId: s.chatKeyHolders.userId, fp: s.chatKeyHolders.identityFingerprint }).from(s.chatKeyHolders).where(eq(s.chatKeyHolders.scope, key));
    const people = scope === "platform"
      ? await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(and(eq(s.users.systemRole, "system_master"), isNull(s.users.deletedAt)))
      : await db.selectDistinct({ id: s.users.id, name: s.users.name }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
        .where(and(eq(s.memberships.schoolId, key), isNull(s.users.deletedAt), sql`(${s.memberships.role} = 'institution_admin' or (${s.memberships.attributes}->>'safeguardingLead')::boolean is true)`));
    const ids = people.map((p) => p.id);
    const idents = ids.length ? await db.select().from(s.chatIdentities).where(inArray(s.chatIdentities.userId, ids)) : [];
    return {
      myWrap: mine.wrap,
      people: people.map((p) => {
        const idn = idents.find((i) => i.userId === p.id);
        const h = holders.find((x) => x.userId === p.id);
        return { userId: p.id, name: p.name, publicKey: idn?.publicKey ?? null, fingerprint: idn?.fingerprint ?? null, holds: !!h && h.fp === idn?.fingerprint };
      }),
    };
  });
}

/** Gives another lead (or System Master) their own copy, wrapped in the browser of someone who already holds it. */
export async function grantHolder(input: { scope: "school" | "platform"; userId: string; fingerprint: string; wrap: Wrapped }) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const v = z.object({ scope: z.enum(["school", "platform"]), userId: z.uuid(), fingerprint: z.string().min(8).max(32), wrap: wrapZ }).parse(input);
    const cands = await holderCandidates(v.scope);
    if (!cands.ok) throw new Forbidden(cands.error);
    const target = cands.data.people.find((p) => p.userId === v.userId);
    if (!target || !target.fingerprint) throw new UserError("That person can't hold this key, or hasn't set up a chat passcode yet.");
    if (target.fingerprint !== v.fingerprint) throw new UserError("Their chat key changed. Reload and try again.");
    const key = v.scope === "platform" ? "platform" : ctx.school!.id;
    await db.insert(s.chatKeyHolders).values({ scope: key, userId: v.userId, identityFingerprint: v.fingerprint, wrap: v.wrap, addedBy: ctx.user.id })
      .onConflictDoUpdate({ target: [s.chatKeyHolders.scope, s.chatKeyHolders.userId], set: { identityFingerprint: v.fingerprint, wrap: v.wrap, addedBy: ctx.user.id, createdAt: new Date() } });
    await audit(ctx, "chat.key_holder_added", v.scope === "platform" ? "platform_chat_key" : "school", v.scope === "platform" ? null : key, { holder: v.userId });
    return { name: target.name };
  });
}

/* ---------- Conversations ---------- */

type Mode = "member" | "safeguarding" | "support";

async function conversationFor(ctx: Ctx, conversationId: string) {
  if (!ctx.school) throw new Forbidden();
  const c = await db.query.conversations.findFirst({ where: and(eq(s.conversations.id, conversationId), eq(s.conversations.schoolId, ctx.school.id)) });
  if (!c) throw new UserError("Chat not found.");
  return c;
}

/** Everything the browser needs to show a chat, for a member, an approved safeguarding request, or a support sign-in. */
export async function loadConversation(conversationId: string, requestId?: string | null) {
  return run(async () => {
    const ctx = await requireCtx();
    const c = await conversationFor(ctx, z.uuid().parse(conversationId));
    const mem = await db.select({ userId: s.conversationMembers.userId, canPost: s.conversationMembers.canPost, name: s.users.name, lastReadAt: s.conversationMembers.lastReadAt, typingUntil: s.conversationMembers.typingUntil }).from(s.conversationMembers)
      .innerJoin(s.users, eq(s.users.id, s.conversationMembers.userId)).where(eq(s.conversationMembers.conversationId, c.id));
    const me = mem.find((m) => m.userId === ctx.user.id);
    let mode: Mode;
    let request: typeof s.chatAccessRequests.$inferSelect | undefined;
    if (ctx.impersonation) mode = "support";
    else if (requestId) {
      request = await db.query.chatAccessRequests.findFirst({ where: and(eq(s.chatAccessRequests.id, z.uuid().parse(requestId)), eq(s.chatAccessRequests.conversationId, c.id)) });
      if (!request || request.requestedBy !== ctx.user.id || !holdsSafeguarding(ctx) || !accessOpen(request, new Date())) throw new Forbidden("This access request isn't open for you.");
      mode = "safeguarding";
    } else if (me && ctx.perms.has("chat.use")) mode = "member";
    else throw new Forbidden("You're not in this chat.");

    const ids = mem.map((m) => m.userId);
    const [idents, wraps, schoolKey, msgs] = await Promise.all([
      ids.length ? db.select({ userId: s.chatIdentities.userId, publicKey: s.chatIdentities.publicKey, fingerprint: s.chatIdentities.fingerprint }).from(s.chatIdentities).where(inArray(s.chatIdentities.userId, ids)) : [],
      db.select().from(s.conversationKeys).where(eq(s.conversationKeys.conversationId, c.id)),
      db.query.safeguardingKeys.findFirst({ where: eq(s.safeguardingKeys.schoolId, c.schoolId) }),
      db.select().from(s.messages).where(and(eq(s.messages.conversationId, c.id), isNull(s.messages.hiddenAt))).orderBy(asc(s.messages.createdAt)).limit(300),
    ]);
    // Which copies of the key the browser may receive: a member gets their own; outside readers get the safeguarding copies.
    const mine = mode === "member" ? wraps.filter((w) => w.userId === ctx.user.id) : wraps.filter((w) => w.userId === null);
    let unlock: null | { holderWrap: Wrapped; platformWrap?: Wrapped; identity: { lockedPrivate: Locked; fingerprint: string } } = null;
    if (mode !== "member") {
      if (!schoolKey) throw new UserError("This school has no safeguarding key, so there is nothing encrypted to open.");
      const reader = mode === "support" ? ctx.impersonation!.by.id : ctx.user.id;
      const ident = await identityOf(reader);
      const holder = await db.query.chatKeyHolders.findFirst({ where: and(eq(s.chatKeyHolders.scope, mode === "support" ? "platform" : c.schoolId), eq(s.chatKeyHolders.userId, reader)) });
      if (ident && holder && holder.identityFingerprint === ident.fingerprint) {
        unlock = { holderWrap: holder.wrap, identity: { lockedPrivate: ident.lockedPrivate, fingerprint: ident.fingerprint }, ...(mode === "support" ? { platformWrap: schoolKey.platformWrap } : {}) };
      }
    }
    // Log every message shown outside the members, before it leaves the server.
    if (mode !== "member" && msgs.length) {
      await db.insert(s.chatAccessLog).values(msgs.map((m) => ({ messageId: m.id, conversationId: c.id, requestId: request?.id ?? null, impersonationId: ctx.impersonation?.id ?? null, openedBy: mode === "support" ? ctx.impersonation!.by.id : ctx.user.id })));
      await audit(ctx, mode === "support" ? "chat.support_view" : "chat.safeguarding_view", "conversation", c.id, { messages: msgs.length, request: request?.id ?? null });
    } else if (mode === "member") {
      await db.update(s.conversationMembers).set({ lastReadAt: new Date() }).where(and(eq(s.conversationMembers.conversationId, c.id), eq(s.conversationMembers.userId, ctx.user.id)));
      await touchSeen(ctx.user.id);
    }
    // Online, typing and read receipts (C-EDU-058): only for members, and only what both people share. Outside readers see none of it.
    const now = new Date();
    const pres = mode === "member" ? await presenceOf(ids) : new Map<string, Awaited<ReturnType<typeof presenceOf>> extends Map<string, infer V> ? V : never>();
    const myPres = pres.get(ctx.user.id);
    const lastMine = [...msgs].reverse().find((m) => m.senderId === ctx.user.id)?.createdAt ?? null;
    const live = mode !== "member" ? { online: [] as string[], typing: [] as string[], seenBy: [] as string[] } : {
      online: mem.filter((m) => m.userId !== ctx.user.id && visibleOnline(myPres, pres.get(m.userId), now)).map((m) => m.userId),
      typing: mem.filter((m) => m.userId !== ctx.user.id && isTyping(m.typingUntil, now)).map((m) => m.userId),
      seenBy: seenBy(lastMine, mem.filter((m) => m.userId !== ctx.user.id).map((m) => ({ userId: m.userId, lastReadAt: m.lastReadAt, shared: receiptsShared(myPres, pres.get(m.userId)) }))),
    };
    const sec = ctx.school!.settings.security;
    return {
      mode,
      conversation: { id: c.id, title: c.title, keyVersion: c.keyVersion, involvesMinor: c.involvesMinor, kind: c.kind },
      me: { userId: ctx.user.id, canPost: mode === "member" && !!me?.canPost && !ctx.impersonation && !(await chatRefused(c.schoolId, [ctx.user.id])).size },
      members: mem.map((x) => { const i = idents.find((y) => y.userId === x.userId); return { userId: x.userId, canPost: x.canPost, name: x.name, publicKey: i?.publicKey ?? null, fingerprint: i?.fingerprint ?? null }; }),
      live,
      schoolKey: schoolKey ? { publicKey: schoolKey.publicKey, fingerprint: schoolKey.fingerprint } : null,
      wrapIndex: wraps.map((w) => ({ version: w.version, userId: w.userId, fingerprint: w.fingerprint })),
      myWraps: mine.map((w) => ({ version: w.version, wrap: w.wrap })),
      unlock,
      filter: { strict: !!sec?.filterStrict, extraWords: sec?.filterExtraWords ?? [], minor: c.involvesMinor },
      endsAt: request?.endsAt?.toISOString() ?? ctx.impersonation?.endsAt.toISOString() ?? null,
      messages: msgs.map((m) => ({ id: m.id, senderId: m.senderId, createdAt: m.createdAt.toISOString(), keyVersion: m.keyVersion,
        body: m.keyVersion ? m.body : null, text: m.keyVersion ? null : openMessage(m.body) })),
    };
  });
}

type WrapIn = { userId: string | null; fingerprint: string; wrap: Wrapped };
const wrapsZ = z.array(z.object({ userId: z.uuid().nullable(), fingerprint: z.string().min(8).max(32), wrap: wrapZ })).max(500);

async function memberOrThrow(ctx: Ctx, conversationId: string) {
  const c = await conversationFor(ctx, conversationId);
  const m = await db.query.conversationMembers.findFirst({ where: and(eq(s.conversationMembers.conversationId, c.id), eq(s.conversationMembers.userId, ctx.user.id)) });
  if (!m) throw new Forbidden("You're not in this chat.");
  return { c, m };
}

/** Checks each copy goes to a current member's current key, or to the school's current safeguarding key. */
async function checkWraps(c: { id: string; schoolId: string }, wraps: WrapIn[]) {
  const mem = await db.select({ userId: s.conversationMembers.userId, fp: s.chatIdentities.fingerprint }).from(s.conversationMembers)
    .leftJoin(s.chatIdentities, eq(s.chatIdentities.userId, s.conversationMembers.userId)).where(eq(s.conversationMembers.conversationId, c.id));
  const sk = await db.query.safeguardingKeys.findFirst({ where: eq(s.safeguardingKeys.schoolId, c.schoolId) });
  for (const w of wraps) {
    if (w.userId === null) { if (!sk || sk.fingerprint !== w.fingerprint) throw new UserError("The school's safeguarding key changed. Reload and try again."); continue; }
    const m = mem.find((x) => x.userId === w.userId);
    if (!m || m.fp !== w.fingerprint) throw new UserError("Someone's chat key changed. Reload and try again.");
  }
  return sk;
}

/** Starts encryption for a chat (or a new key version): copies for the sender, the other members who have keys, and safeguarding. */
export async function startKeyVersion(conversationId: string, version: number, input: WrapIn[]) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    await assertFeature(ctx.school!.id, "chat");
    const { c } = await memberOrThrow(ctx, z.uuid().parse(conversationId));
    const wraps = wrapsZ.parse(input);
    version = z.number().int().min(1).parse(version);
    if (version !== (c.keyVersion ?? 0) + 1) throw new UserError("This chat's key just changed. Reload and try again.");
    if (!wraps.some((w) => w.userId === null)) throw new UserError("A safeguarding copy is required.");
    if (!wraps.some((w) => w.userId === ctx.user.id)) throw new UserError("Your own copy is missing.");
    await checkWraps(c, wraps);
    await db.transaction(async (tx) => {
      const moved = await tx.update(s.conversations).set({ keyVersion: version })
        .where(and(eq(s.conversations.id, c.id), c.keyVersion === null ? isNull(s.conversations.keyVersion) : eq(s.conversations.keyVersion, c.keyVersion))).returning({ id: s.conversations.id });
      if (!moved.length) throw new UserError("This chat's key just changed. Reload and try again.");
      await tx.insert(s.conversationKeys).values(wraps.map((w) => ({ conversationId: c.id, version, userId: w.userId, fingerprint: w.fingerprint, wrap: w.wrap })));
      await audit(ctx, "chat.key_version", "conversation", c.id, { version, copies: wraps.length }, tx);
    });
    return { version };
  });
}

/** Adds copies for members who joined or reset their key since. Any member's browser can do this when it opens the chat. */
export async function addKeyCopies(conversationId: string, input: (WrapIn & { version: number })[]) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    const { c } = await memberOrThrow(ctx, z.uuid().parse(conversationId));
    const wraps = z.array(z.object({ version: z.number().int().min(1), userId: z.uuid().nullable(), fingerprint: z.string().min(8).max(32), wrap: wrapZ })).max(500).parse(input);
    if (wraps.some((w) => w.version > (c.keyVersion ?? 0))) throw new UserError("Unknown key version.");
    await checkWraps(c, wraps);
    for (const w of wraps) {
      const where = and(eq(s.conversationKeys.conversationId, c.id), eq(s.conversationKeys.version, w.version), w.userId ? eq(s.conversationKeys.userId, w.userId) : isNull(s.conversationKeys.userId));
      await db.delete(s.conversationKeys).where(where);
      await db.insert(s.conversationKeys).values({ conversationId: c.id, version: w.version, userId: w.userId, fingerprint: w.fingerprint, wrap: w.wrap });
    }
    return { added: wraps.length };
  });
}

export async function sendEncrypted(conversationId: string, version: number, sealed: unknown) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!ctx.perms.has("chat.use")) throw new Forbidden();
    if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
    await assertFeature(ctx.school!.id, "chat");
    const { c, m } = await memberOrThrow(ctx, z.uuid().parse(conversationId));
    if (!m.canPost) throw new Forbidden("You can read this chat but not post in it.");
    if ((await chatRefused(c.schoolId, [ctx.user.id])).size) throw new Forbidden(CHAT_NO);
    if (!z.custom(isSealed).safeParse(sealed).success) throw new UserError("That message couldn't be sent.");
    version = z.number().int().min(1).parse(version);
    if (c.keyVersion !== version) throw new UserError("This chat's key just changed. Reload and send again.");
    const [{ n }] = await db.select({ n: count() }).from(s.messages).where(and(eq(s.messages.senderId, ctx.user.id), gt(s.messages.createdAt, new Date(Date.now() - 60_000))));
    if (n >= 20) throw new UserError("You're sending messages too fast. Wait a minute.");
    const [row] = await db.insert(s.messages).values({ conversationId: c.id, senderId: ctx.user.id, body: JSON.stringify(sealed), keyVersion: version }).returning({ id: s.messages.id });
    await onChatMessage(ctx, c.id);
    await db.update(s.conversationMembers).set({ lastReadAt: new Date(), typingUntil: null }).where(and(eq(s.conversationMembers.conversationId, c.id), eq(s.conversationMembers.userId, ctx.user.id)));
    return { id: row.id };
  });
}

/**
 * The content filter now runs in the sender's browser. When it flags something worrying (for example self-harm or
 * grooming), the browser sends that excerpt here so a safeguarding case opens, as before. Nothing else leaves the device.
 */
export async function reportFlag(conversationId: string, flag: { category: string; severity: "urgent" | "high" | "normal"; excerpt: string; action: string }) {
  return run(async () => {
    const ctx = await requireCtx();
    const { c } = await memberOrThrow(ctx, z.uuid().parse(conversationId));
    const v = z.object({ category: z.string().max(40), severity: z.enum(["urgent", "high", "normal"]), excerpt: z.string().max(300), action: z.enum(["allow", "mask", "block"]) }).parse(flag);
    await db.insert(s.moderationEvents).values({ schoolId: c.schoolId, userId: ctx.user.id, context: "chat", action: v.action === "allow" ? "flag" : v.action, categories: [v.category], excerpt: v.excerpt });
    const st = await studentOf(ctx.user.id, c.schoolId);
    await openCase(ctx, { studentId: st?.id ?? null, source: "filter", category: v.category, severity: v.severity,
      summary: `The content filter on ${ctx.user.name}'s device caught possible ${v.category.replace("_", "-")} in a chat: “${v.excerpt}”` });
    return { reported: true };
  });
}

/* ---------- Safeguarding access requests ---------- */

export async function requestChatAccess(input: { caseId: string; conversationId: string; reason: string; minutes: number }) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!holdsSafeguarding(ctx)) throw new Forbidden();
    const v = z.object({ caseId: z.uuid(), conversationId: z.uuid(), reason: z.string().trim().min(20, "Write the reason in at least 20 characters.").max(1000), minutes: z.number().int().min(5).max(120) }).parse(input);
    const kase = await db.query.safeguardingCases.findFirst({ where: and(eq(s.safeguardingCases.id, v.caseId), eq(s.safeguardingCases.schoolId, ctx.school!.id)) });
    if (!kase || kase.status === "closed") throw new UserError("Access needs an open safeguarding case.");
    const c = await conversationFor(ctx, v.conversationId);
    const allowed = await caseConversations(kase.studentId, ctx.school!.id);
    if (!allowed.some((x) => x.id === c.id)) throw new UserError("That chat doesn't involve the student in this case.");
    const [row] = await db.insert(s.chatAccessRequests).values({ schoolId: ctx.school!.id, conversationId: c.id, caseId: kase.id, requestedBy: ctx.user.id, reason: v.reason, minutes: v.minutes }).returning();
    await db.insert(s.safeguardingNotes).values({ caseId: kase.id, by: ctx.user.id, note: `Asked to open a chat for ${v.minutes} minutes: ${v.reason}` });
    await audit(ctx, "chat.access_requested", "chat_access_request", row.id, { case: kase.id, conversation: c.id, minutes: v.minutes });
    return { id: row.id };
  });
}

export async function decideChatAccess(input: { id: string; approve: boolean }) {
  return run(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx);
    if (!holdsSafeguarding(ctx)) throw new Forbidden();
    const v = z.object({ id: z.uuid(), approve: z.boolean() }).parse(input);
    const r = await db.query.chatAccessRequests.findFirst({ where: and(eq(s.chatAccessRequests.id, v.id), eq(s.chatAccessRequests.schoolId, ctx.school!.id)) });
    if (!r || r.status !== "pending") throw new UserError("This request has already been decided.");
    if (!canApproveAccess(r, ctx.user.id)) throw new Forbidden("A second safeguarding lead has to approve this, not the person who asked.");
    const now = new Date();
    await db.update(s.chatAccessRequests).set({ status: v.approve ? "approved" : "rejected", decidedBy: ctx.user.id, decidedAt: now, endsAt: v.approve ? new Date(now.getTime() + r.minutes * 60_000) : null })
      .where(and(eq(s.chatAccessRequests.id, r.id), eq(s.chatAccessRequests.status, "pending")));
    await db.insert(s.safeguardingNotes).values({ caseId: r.caseId, by: ctx.user.id, note: v.approve ? `Approved chat access for ${r.minutes} minutes.` : "Turned down the chat access request." });
    await audit(ctx, v.approve ? "chat.access_approved" : "chat.access_rejected", "chat_access_request", r.id);
    return { approved: v.approve };
  });
}

export async function endChatAccess(id: string) {
  return run(async () => {
    const ctx = await requireCtx();
    if (!holdsSafeguarding(ctx)) throw new Forbidden();
    const r = await db.query.chatAccessRequests.findFirst({ where: and(eq(s.chatAccessRequests.id, z.uuid().parse(id)), eq(s.chatAccessRequests.schoolId, ctx.school!.id)) });
    if (!r || r.status !== "approved") throw new UserError("This access isn't running.");
    await db.update(s.chatAccessRequests).set({ status: "ended", endsAt: new Date() }).where(eq(s.chatAccessRequests.id, r.id));
    await audit(ctx, "chat.access_ended", "chat_access_request", r.id);
    return { ended: true };
  });
}

/** Shows "typing" to the other members for a few seconds (C-EDU-058). Never from a support sign-in. */
export async function chatTyping(conversationId: string) {
  return run(async () => {
    const ctx = await requireCtx();
    if (ctx.impersonation || !ctx.perms.has("chat.use")) return { ok: false };
    const { c, m } = await memberOrThrow(ctx, z.uuid().parse(conversationId));
    if (!m.canPost) return { ok: false };
    await db.update(s.conversationMembers).set({ typingUntil: new Date(Date.now() + TYPING_MS) }).where(and(eq(s.conversationMembers.conversationId, c.id), eq(s.conversationMembers.userId, ctx.user.id)));
    return { ok: true };
  });
}
