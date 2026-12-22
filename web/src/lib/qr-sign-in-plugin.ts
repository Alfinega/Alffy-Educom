import { createHash, randomBytes } from "node:crypto";
import type { GenericEndpointContext } from "@better-auth/core";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { expireCookie, setSessionCookie } from "better-auth/cookies";
import { and, eq, gt, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { deviceName } from "./notifications";
import { promptNumbers } from "./sign-in-prompt-plugin";
import { passkeyBlock } from "./passkeys";

/**
 * QR sign-in (C-EDU-053), like signing in to a messaging app on a computer. The computer asks for a QR code; EDUCOM keeps
 * a secret in that browser's cookie and only its hash here. A phone already signed in to EDUCOM scans the code, sees the
 * computer's device and address, picks the number the computer shows, and approves. Only the browser holding the secret
 * can then finish, once, within 2 minutes. The approval is checked against the same blocks as any sign-in.
 */

export const QR_MINUTES = 2;
const COOKIE = "educom_qr";
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
type Ctx = GenericEndpointContext;

async function mine(ctx: Ctx) {
  const cookie = ctx.context.createAuthCookie(COOKIE);
  const token = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
  if (!token) return { cookie, row: null };
  const row = await db.query.qrSignIns.findFirst({ where: eq(s.qrSignIns.tokenHash, hash(token)) });
  return { cookie, row };
}
const live = (r: { status: string; expiresAt: Date }) => (r.status === "pending" || r.status === "approved") && r.expiresAt > new Date() ? r.status : r.status === "pending" || r.status === "approved" ? "expired" : r.status;

export const qrSignIn = () => ({
  id: "educom-qr-sign-in",
  endpoints: {
    /** The computer asks for a code. Returns the id for the QR link and the number to show. */
    startQrSignIn: createAuthEndpoint("/educom/qr/start", { method: "POST" }, async (ctx) => {
      const ua = ctx.request?.headers.get("user-agent") ?? ctx.headers?.get("user-agent") ?? null;
      const ip = (ctx.request?.headers ?? ctx.headers)?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
      if (ip) {
        const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.qrSignIns).where(and(eq(s.qrSignIns.ip, ip), gt(s.qrSignIns.createdAt, new Date(Date.now() - 10 * 60_000))));
        if (n >= 30) throw APIError.fromStatus("TOO_MANY_REQUESTS", { message: "Too many QR codes from this network. Wait a few minutes." });
      }
      const token = randomBytes(32).toString("base64url");
      const { number, choices } = promptNumbers();
      const [row] = await db.insert(s.qrSignIns).values({ tokenHash: hash(token), number, choices, device: deviceName(ua), ip, expiresAt: new Date(Date.now() + QR_MINUTES * 60_000) }).returning();
      const cookie = ctx.context.createAuthCookie(COOKIE, { maxAge: QR_MINUTES * 60 });
      await ctx.setSignedCookie(cookie.name, token, ctx.context.secret, cookie.attributes);
      return ctx.json({ id: row.id, number, expiresAt: row.expiresAt.toISOString() });
    }),

    /** Polled by the computer. */
    qrSignInStatus: createAuthEndpoint("/educom/qr/status", { method: "GET" }, async (ctx) => {
      const { row } = await mine(ctx);
      return ctx.json({ status: (row ? live(row) : "none") as "none" | "pending" | "approved" | "denied" | "used" | "expired" });
    }),

    /** After approval on the phone: this browser becomes signed in as the person who approved. */
    finishQrSignIn: createAuthEndpoint("/educom/qr/finish", { method: "POST" }, async (ctx) => {
      const { cookie, row } = await mine(ctx);
      if (!row || live(row) !== "approved" || !row.userId) throw APIError.fromStatus("FORBIDDEN", { message: "This QR code hasn't been approved." });
      const [claimed] = await db.update(s.qrSignIns).set({ status: "used" }).where(and(eq(s.qrSignIns.id, row.id), eq(s.qrSignIns.status, "approved"))).returning();
      if (!claimed) throw APIError.fromStatus("CONFLICT", { message: "This QR code has already been used." });
      expireCookie(ctx, cookie);
      const why = await passkeyBlock(row.userId);
      if (why) throw APIError.fromStatus("FORBIDDEN", { message: why });
      const user = await ctx.context.internalAdapter.findUserById(row.userId);
      if (!user) throw APIError.fromStatus("UNAUTHORIZED", { message: "Account not found." });
      const session = await ctx.context.internalAdapter.createSession(row.userId);
      if (!session) throw APIError.fromStatus("INTERNAL_SERVER_ERROR", { message: "Couldn't sign you in. Try again." });
      await setSessionCookie(ctx, { session, user });
      await db.insert(s.auditLogs).values({ userId: row.userId, action: "auth.qr_used", entity: "user", entityId: row.userId, meta: { qrId: row.id, device: row.device, ip: row.ip } });
      return ctx.json({ ok: true });
    }),
  },
  rateLimit: [{ pathMatcher: (path: string) => path.startsWith("/educom/qr/"), window: 60, max: 60 }],
});
