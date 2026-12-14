import { createHash, randomInt } from "node:crypto";
import type { GenericEndpointContext } from "@better-auth/core";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { expireCookie, setSessionCookie } from "better-auth/cookies";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { deviceName, notify } from "./notifications";

/**
 * Google-style sign-in prompts as a Better Auth plugin. After the password, instead of an authenticator code,
 * the browser or app that is signing in can ask the person's other signed-in devices "Is it you?".
 * It shows a number; the person taps the same number on their other device (number matching), then this
 * browser finishes signing in. Everything is tied to Better Auth's own two-step cookie, so only the browser
 * that typed the right password can use the approval, and only once, within 2 minutes.
 */

const TWO_FACTOR_COOKIE = "two_factor"; // Better Auth's two-step sign-in cookie (TWO_FACTOR_COOKIE_NAME)
export const PROMPT_MINUTES = 2;
const MAX_PER_10_MIN = 5;

const hash = (v: string) => createHash("sha256").update(v).digest("hex");

/** Three different two-digit numbers, one of them the answer, in random order. */
export function promptNumbers() {
  const set = new Set<number>();
  while (set.size < 3) set.add(randomInt(10, 100));
  const choices = [...set];
  return { number: choices[randomInt(0, 3)], choices };
}

type Ctx = GenericEndpointContext;

/** The person who passed the password in this browser, from Better Auth's signed two-step cookie. */
async function pendingSignIn(ctx: Ctx) {
  const cookie = ctx.context.createAuthCookie(TWO_FACTOR_COOKIE);
  const identifier = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
  if (!identifier) throw APIError.fromStatus("UNAUTHORIZED", { message: "Your sign-in took too long. Start again with your email and password." });
  const v = await ctx.context.internalAdapter.findVerificationValue(identifier);
  if (!v || new Date(v.expiresAt).getTime() <= Date.now()) throw APIError.fromStatus("UNAUTHORIZED", { message: "Your sign-in took too long. Start again with your email and password." });
  return { identifier, userId: v.value as string, challenge: hash(identifier), cookie };
}

const latest = (challenge: string) =>
  db.query.signInPrompts.findFirst({ where: eq(s.signInPrompts.challenge, challenge), orderBy: desc(s.signInPrompts.createdAt) });

export const signInPrompts = () => ({
  id: "educom-sign-in-prompts",
  endpoints: {
    /** Sends "Is it you?" to the person's other signed-in devices. Returns the number to show on this screen. */
    startSignInPrompt: createAuthEndpoint("/educom/prompt/start", { method: "POST" }, async (ctx) => {
      const p = await pendingSignIn(ctx);
      const tf = await db.query.twoFactors.findFirst({ where: eq(s.twoFactors.userId, p.userId) });
      if (tf?.lockedUntil && tf.lockedUntil > new Date()) throw APIError.fromStatus("FORBIDDEN", { message: "Two-step sign-in is locked for a few minutes after too many wrong codes. Try again later." });
      const devices = await db.select({ id: s.sessions.id }).from(s.sessions)
        .where(and(eq(s.sessions.userId, p.userId), gt(s.sessions.expiresAt, new Date()), isNull(s.sessions.impersonatedBy)));
      if (!devices.length) throw APIError.fromStatus("BAD_REQUEST", { message: "You aren't signed in to EDUCOM on any other device, so there's nowhere to send a prompt. Use your authenticator code or a backup code." });
      const [{ recent }] = await db.select({ recent: sql<number>`count(*)::int` }).from(s.signInPrompts)
        .where(and(eq(s.signInPrompts.userId, p.userId), gt(s.signInPrompts.createdAt, new Date(Date.now() - 10 * 60_000))));
      if (recent >= MAX_PER_10_MIN) throw APIError.fromStatus("TOO_MANY_REQUESTS", { message: "Too many prompts. Wait 10 minutes, or use your authenticator code." });

      // A new prompt replaces any earlier one from this sign-in.
      await db.update(s.signInPrompts).set({ status: "expired" }).where(and(eq(s.signInPrompts.challenge, p.challenge), eq(s.signInPrompts.status, "pending")));
      const { number, choices } = promptNumbers();
      const ua = ctx.request?.headers.get("user-agent") ?? ctx.headers?.get("user-agent") ?? null;
      const ip = (ctx.request?.headers ?? ctx.headers)?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
      const device = deviceName(ua);
      const [row] = await db.insert(s.signInPrompts).values({
        userId: p.userId, challenge: p.challenge, number, choices, device, ip, expiresAt: new Date(Date.now() + PROMPT_MINUTES * 60_000),
      }).returning();
      await notify(p.userId, { kind: "sign_in_prompt", title: "Are you trying to sign in?", body: `${device}${ip ? ` · ${ip}` : ""}`, promptId: row.id });
      await db.insert(s.auditLogs).values({ userId: p.userId, action: "auth.prompt_sent", entity: "user", entityId: p.userId, meta: { device, ip } });
      return ctx.json({ id: row.id, number, expiresAt: row.expiresAt.toISOString(), devices: devices.length });
    }),

    /** Polled by the screen that is signing in. */
    signInPromptStatus: createAuthEndpoint("/educom/prompt/status", { method: "GET" }, async (ctx) => {
      const p = await pendingSignIn(ctx);
      const r = await latest(p.challenge);
      if (!r) return ctx.json({ status: "none" as const });
      const status = r.status === "pending" && r.expiresAt <= new Date() ? "expired" : r.status;
      return ctx.json({ status: status as "pending" | "approved" | "denied" | "used" | "expired" });
    }),

    /** After approval on another device: turns this browser's two-step cookie into a signed-in session. */
    finishSignInPrompt: createAuthEndpoint("/educom/prompt/finish", { method: "POST" }, async (ctx) => {
      const p = await pendingSignIn(ctx);
      const r = await latest(p.challenge);
      if (!r || r.status !== "approved" || r.userId !== p.userId) throw APIError.fromStatus("FORBIDDEN", { message: "This sign-in hasn't been approved." });
      // One use.
      const [claimed] = await db.update(s.signInPrompts).set({ status: "used" })
        .where(and(eq(s.signInPrompts.id, r.id), inArray(s.signInPrompts.status, ["approved"]))).returning();
      if (!claimed) throw APIError.fromStatus("CONFLICT", { message: "This approval has already been used." });
      const consumed = await ctx.context.internalAdapter.consumeVerificationValue(p.identifier);
      if (!consumed || consumed.value !== p.userId) {
        expireCookie(ctx, p.cookie);
        throw APIError.fromStatus("UNAUTHORIZED", { message: "Your sign-in took too long. Start again with your email and password." });
      }
      const user = await ctx.context.internalAdapter.findUserById(p.userId);
      if (!user) throw APIError.fromStatus("UNAUTHORIZED", { message: "Account not found." });
      const dontRemember = await ctx.getSignedCookie(ctx.context.authCookies.dontRememberToken.name, ctx.context.secret);
      const session = await ctx.context.internalAdapter.createSession(p.userId, !!dontRemember);
      if (!session) throw APIError.fromStatus("INTERNAL_SERVER_ERROR", { message: "Couldn't sign you in. Try again." });
      await setSessionCookie(ctx, { session, user });
      expireCookie(ctx, p.cookie);
      await db.insert(s.auditLogs).values({ userId: p.userId, action: "auth.prompt_used", entity: "user", entityId: p.userId, meta: { promptId: r.id } });
      return ctx.json({ ok: true });
    }),
  },
  rateLimit: [{ pathMatcher: (path: string) => path.startsWith("/educom/prompt/"), window: 60, max: 60 }],
});
