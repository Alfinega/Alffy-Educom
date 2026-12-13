import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, getSessionFromCtx, sessionMiddleware } from "better-auth/api";
import { deleteSessionCookie, expireCookie, setSessionCookie } from "better-auth/cookies";
import { and, eq } from "drizzle-orm";
import * as z from "zod";
import { db, schema as s } from "@/db";
import { canRequest, startProblem, targetProblem } from "./impersonation-rules";
import { endImpersonation } from "./impersonation";
import { loginBlock } from "./safety";

/**
 * Support sign-in as a Better Auth plugin, modelled on Better Auth's admin plugin impersonation but with
 * EDUCOM's rules: a two-person approved request, one use, a hard end time, and the staff member's own
 * session kept aside (signed cookie) so "Stop" returns them to it.
 */
const STAFF_COOKIE = "support_return";

export const supportSignIn = () => ({
  id: "educom-support-sign-in",
  schema: {
    session: {
      fields: {
        impersonatedBy: { type: "string", required: false, input: false },
        impersonationId: { type: "string", required: false, input: false },
      },
    },
  },
  endpoints: {
    startSupportSession: createAuthEndpoint("/educom/impersonation/start", {
      method: "POST",
      body: z.object({ requestId: z.uuid() }),
      use: [sessionMiddleware],
    }, async (ctx) => {
      const me = ctx.context.session;
      if ((me.session as { impersonatedBy?: string | null }).impersonatedBy) throw APIError.fromStatus("FORBIDDEN", { message: "Stop the current support session first." });
      const staff = await db.query.users.findFirst({ where: eq(s.users.id, me.user.id) });
      if (!staff || !canRequest(staff.systemRole)) throw APIError.fromStatus("FORBIDDEN", { message: "Only EDUCOM System Admins and System Masters can do this." });
      if (!staff.twoFactorEnabled) throw APIError.fromStatus("FORBIDDEN", { message: "Turn on two-step sign-in first." });
      const r = await db.query.impersonations.findFirst({ where: eq(s.impersonations.id, ctx.body.requestId) });
      if (!r) throw APIError.fromStatus("NOT_FOUND", { message: "Request not found." });
      const problem = startProblem(r, staff.id);
      if (problem) throw APIError.fromStatus("FORBIDDEN", { message: problem });
      const target = await db.query.users.findFirst({ where: eq(s.users.id, r.targetUserId) });
      const bad = targetProblem(staff.id, target) ?? (target ? await loginBlock(target.id, target.systemRole) : null);
      if (bad || !target) throw APIError.fromStatus("FORBIDDEN", { message: bad ?? "Account not found." });

      // One use: only the first start moves the request from approved to active.
      const now = new Date();
      const endsAt = new Date(now.getTime() + r.minutes * 60_000);
      const [claimed] = await db.update(s.impersonations).set({ status: "active", startedAt: now, endsAt })
        .where(and(eq(s.impersonations.id, r.id), eq(s.impersonations.status, "approved"))).returning();
      if (!claimed) throw APIError.fromStatus("CONFLICT", { message: "This approval has already been used." });

      const session = await ctx.context.internalAdapter.createSession(target.id, true, {
        impersonatedBy: staff.id, impersonationId: r.id, activeSchoolId: r.schoolId, expiresAt: endsAt,
      }, true);
      if (!session) throw APIError.fromStatus("INTERNAL_SERVER_ERROR", { message: "Couldn't start the session." });
      await db.insert(s.auditLogs).values({
        userId: staff.id, schoolId: r.schoolId, action: "impersonation.started", entity: "impersonation", entityId: r.id,
        meta: { target: target.id, approvedBy: r.decidedBy, reason: r.reason, endsAt: endsAt.toISOString(), silent: !!r.silentReason },
      });

      // Keep the staff member's own session aside so Stop can return them to it.
      const keep = ctx.context.createAuthCookie(STAFF_COOKIE);
      await ctx.setSignedCookie(keep.name, me.session.token, ctx.context.secret, { ...ctx.context.authCookies.sessionToken.attributes, maxAge: r.minutes * 60 + 3600 });
      deleteSessionCookie(ctx);
      await setSessionCookie(ctx, { session, user: target }, true);
      return ctx.json({ ok: true, endsAt });
    }),

    stopSupportSession: createAuthEndpoint("/educom/impersonation/stop", { method: "POST", requireHeaders: true }, async (ctx) => {
      const found = await getSessionFromCtx(ctx);
      const sess = found?.session as { impersonatedBy?: string | null; impersonationId?: string | null } | undefined;
      if (!found || !sess?.impersonationId || !sess.impersonatedBy) throw APIError.fromStatus("BAD_REQUEST", { message: "You aren't in a support session." });
      await endImpersonation(sess.impersonationId, "stopped", sess.impersonatedBy);
      await ctx.context.internalAdapter.deleteSession(found.session.token);

      const keep = ctx.context.createAuthCookie(STAFF_COOKIE);
      const token = await ctx.getSignedCookie(keep.name, ctx.context.secret);
      expireCookie(ctx, keep);
      const own = token ? await ctx.context.internalAdapter.findSession(token) : null;
      if (own && own.session.userId === sess.impersonatedBy) {
        await setSessionCookie(ctx, own);
        return ctx.json({ restored: true });
      }
      deleteSessionCookie(ctx);
      return ctx.json({ restored: false });
    }),
  },
}) satisfies BetterAuthPlugin;
