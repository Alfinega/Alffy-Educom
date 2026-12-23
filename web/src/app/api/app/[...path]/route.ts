import { and, eq } from "drizzle-orm";
import { tFor, userLanguage } from "@/lib/i18n";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { auth } from "@/lib/better-auth";
import {
  appCtx, cors, errorMessage, hasSessionToken, hasTwoFactorCookie, openHandoff, originAllowed, safePath, sealHandoff,
  sessionCookies, SESSION_HEADER, snapshot, type OpResult,
} from "@/lib/app-api";
import { recordAttendance } from "@/lib/attendance-service";
import { moderate } from "@/lib/moderation";
import { audit } from "@/lib/audit";
import { Forbidden, refuseInSupportSession } from "@/lib/auth";
import { APP_EMBED_COOKIE } from "@/lib/app-session";
import { confirmSetup, explainSignInCode, restartSetup, setupDetails } from "@/lib/two-factor";
import { UserError } from "@/lib/errors";
import { feed, markRead, notify } from "@/lib/notifications";
import { decidePrompt } from "@/lib/sign-in-prompt";
import { onAnnouncement, syncWaiting } from "@/lib/notify-events";
import { emit } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

const signInBody = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });
const codeBody = z.object({ code: z.string().trim().min(6).max(40) });
const opSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string().min(1).max(64), type: z.literal("attendance.mark"), at: z.string().max(40),
    streamId: z.uuid(), date: z.iso.date(),
    rows: z.array(z.object({ studentId: z.uuid(), status: z.enum(["present", "late", "absent", "excused"]), note: z.string().max(200).optional() })).min(1).max(300),
  }),
  z.object({
    id: z.string().min(1).max(64), type: z.literal("announcement.post"), at: z.string().max(40),
    title: z.string().trim().min(1).max(120), body: z.string().trim().min(1).max(2000), audience: z.enum(["all", "staff", "parents", "students"]),
  }),
]);
const syncBody = z.object({ ops: z.array(z.unknown()).max(100) });

const json = (req: Request, body: unknown, status = 200) => cors(req, Response.json(body, { status }));
const fail = (req: Request, status: number, message: string, extra: Record<string, unknown> = {}) => json(req, { error: message, ...extra }, status);

/** Headers Better Auth uses for rate limits, lockout and the audit log. */
function clientHeaders(req: Request, cookie?: string) {
  const h = new Headers();
  for (const k of ["x-forwarded-for", "x-real-ip", "user-agent"]) { const v = req.headers.get(k); if (v) h.set(k, v); }
  if (cookie) h.set("cookie", cookie);
  return h;
}

async function betterAuthError(res: Response) {
  const body = await res.json().catch(() => null) as { message?: string } | null;
  return body?.message || (res.status === 429 ? "Too many attempts. Wait a minute and try again." : "We couldn't sign you in. Try again.");
}

async function readJson(req: Request) {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return null;
  return req.json().catch(() => null);
}

export async function OPTIONS(req: Request) {
  return cors(req, new Response(null, { status: 204 }));
}

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const route = (await params).path.join("/");
  if (route === "open") {
    // The in-app browser lands here: set the session cookies, then show the page.
    const url = new URL(req.url);
    const v = openHandoff(url.searchParams.get("t") ?? "");
    if (!v) return Response.redirect(new URL("/login", url), 303);
    const res = new Response(null, { status: 303, headers: { location: new URL(safePath(v.to), url).toString(), "cache-control": "no-store" } });
    for (const pair of v.cookie.split(/;\s*/).filter(Boolean)) {
      res.headers.append("set-cookie", `${pair}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=43200`);
    }
    // Screens opened from the app show without the website's menus: the app has its own (see (app)/layout.tsx).
    res.headers.append("set-cookie", `${APP_EMBED_COOKIE}=1; Path=/; Secure; SameSite=Lax; Max-Age=31536000`);
    return res;
  }
  if (!originAllowed(req)) return fail(req, 403, "Not allowed from this site.");
  if (route === "notifications") {
    const ctx = await appCtx(req);
    if (!ctx) return fail(req, 401, "Please sign in again.", { signedOut: true });
    await syncWaiting(ctx);
    return json(req, await feed(ctx.user.id, 30, (await tFor(await userLanguage(ctx.user.id))).t));
  }
  if (route === "snapshot") {
    const ctx = await appCtx(req);
    if (!ctx) return fail(req, 401, "Please sign in again.", { signedOut: true });
    return json(req, await snapshot(ctx));
  }
  return fail(req, 404, "Not found.");
}

export async function POST(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const route = (await params).path.join("/");
  if (!originAllowed(req)) return fail(req, 403, "Not allowed from this site.");
  const body = await readJson(req);
  if (body === null) return fail(req, 415, "Send JSON.");
  const cookie = req.headers.get(SESSION_HEADER) ?? "";

  if (route === "sign-in") {
    const v = signInBody.safeParse(body);
    if (!v.success) return fail(req, 400, "Enter your email and password.");
    const res = await auth.api.signInEmail({ body: { email: v.data.email.trim().toLowerCase(), password: v.data.password }, headers: clientHeaders(req), asResponse: true });
    if (!res.ok) return fail(req, res.status === 429 ? 429 : 400, await betterAuthError(res));
    const data = await res.json().catch(() => ({})) as { twoFactorRedirect?: boolean };
    const session = sessionCookies(res.headers.getSetCookie());
    if (data.twoFactorRedirect && hasTwoFactorCookie(session)) return json(req, { step: "code", session });
    if (!hasSessionToken(session)) return fail(req, 400, "We couldn't sign you in. Try again.");
    return json(req, { step: "done", session });
  }

  if (route === "two-factor") {
    const v = codeBody.safeParse(body);
    if (!v.success || !hasTwoFactorCookie(cookie)) return fail(req, 400, "Enter the code from your authenticator app.");
    const code = v.data.code.replace(/\s/g, "");
    const headers = clientHeaders(req, cookie);
    const res = /^\d{6}$/.test(code)
      ? await auth.api.verifyTOTP({ body: { code }, headers, asResponse: true })
      : await auth.api.verifyBackupCode({ body: { code }, headers, asResponse: true });
    if (!res.ok) {
      const clock = /^\d{6}$/.test(code) ? await explainSignInCode(cookie, code) : null;
      return fail(req, 400, clock ?? (await betterAuthError(res)).replace("We couldn't sign you in. Try again.", "That code didn't work."));
    }
    const session = sessionCookies(res.headers.getSetCookie(), cookie);
    if (!hasSessionToken(session)) return fail(req, 400, "That code didn't work.");
    return json(req, { step: "done", session: sessionCookies([], session).split("; ").filter((p) => !p.includes("two_factor")).join("; ") });
  }

  // Second step by prompt: "Is it you?" on the person's other signed-in devices (see lib/sign-in-prompt-plugin.ts).
  if (route === "prompt/start" || route === "prompt/status" || route === "prompt/finish") {
    if (!hasTwoFactorCookie(cookie)) return fail(req, 400, "Start again with your email and password.");
    const headers = clientHeaders(req, cookie);
    const res = route === "prompt/start" ? await auth.api.startSignInPrompt({ headers, asResponse: true })
      : route === "prompt/status" ? await auth.api.signInPromptStatus({ headers, asResponse: true })
      : await auth.api.finishSignInPrompt({ headers, asResponse: true });
    if (!res.ok) return fail(req, res.status === 429 ? 429 : 400, await betterAuthError(res));
    if (route !== "prompt/finish") return json(req, await res.json());
    const session = sessionCookies(res.headers.getSetCookie(), cookie);
    if (!hasSessionToken(session)) return fail(req, 400, "We couldn't sign you in. Try again.");
    return json(req, { step: "done", session: sessionCookies([], session).split("; ").filter((p) => !p.includes("two_factor")).join("; ") });
  }

  if (route === "sign-out") {
    if (hasSessionToken(cookie)) await auth.api.signOut({ headers: clientHeaders(req, cookie) }).catch(() => null);
    return json(req, { ok: true });
  }

  const ctx = await appCtx(req);
  if (!ctx) return fail(req, 401, "Please sign in again.", { signedOut: true });

  if (route === "handoff") {
    const to = safePath((body as { to?: unknown }).to);
    const origin = new URL(req.url).origin;
    return json(req, { url: `${origin}/api/app/open?t=${sealHandoff(cookie, to)}` });
  }

  // First-time two-step sign-in setup, done inside the app (no trip to the website).
  if (route === "two-step/start" || route === "two-step/new-key") {
    if (ctx.user.mfaOn) return fail(req, 400, "Two-step sign-in is already on.");
    try {
      refuseInSupportSession(ctx);
      const d = route === "two-step/start" ? await setupDetails(ctx.user.id, ctx.user.email) : await restartSetup(ctx.user.id, ctx.user.email);
      if (route === "two-step/new-key") await audit(ctx, "account.mfa_new_key", "user", ctx.user.id, { via: "app" });
      return json(req, { ...d, needsPassword: !ctx.needsMfaSetup });
    } catch (e) {
      return fail(req, 400, errorMessage(e));
    }
  }
  if (route === "two-step/confirm") {
    const v = z.object({ code: z.string().trim().min(6).max(12), password: z.string().max(200).optional() }).safeParse(body);
    if (!v.success) return fail(req, 400, "Type the 6-digit code your authenticator app shows for EDUCOM.");
    try {
      refuseInSupportSession(ctx);
      if (ctx.user.mfaOn) throw new UserError("Two-step sign-in is already on.");
      // Turning it on by choice also needs the password; when the role requires it, the code is enough (same as the website).
      if (!ctx.needsMfaSetup) {
        const ok = await auth.api.verifyPassword({ body: { password: v.data.password ?? "" }, headers: clientHeaders(req, cookie) }).then(() => true, () => false);
        if (!ok) throw new UserError("Your password isn't right.");
      }
      const codes = await confirmSetup(ctx.user.id, v.data.code);
      await audit(ctx, "account.mfa_on", "user", ctx.user.id, { via: "app" });
      await notify(ctx.user.id, { kind: "security", title: "Two-step sign-in is on", body: "Sign-ins now need a code from your authenticator app or a prompt on a signed-in device.", href: "/account" });
      return json(req, { ok: true, backupCodes: codes });
    } catch (e) {
      return fail(req, 400, errorMessage(e));
    }
  }

  if (route === "notifications/read") {
    const v = z.object({ read: z.union([z.literal("all"), z.array(z.uuid()).max(100)]) }).safeParse(body);
    if (!v.success) return fail(req, 400, "Nothing to mark.");
    await markRead(ctx.user.id, v.data.read);
    return json(req, { ok: true });
  }
  if (route === "prompt/decide") {
    const v = z.object({ prompt: z.uuid(), answer: z.union([z.number().int().min(10).max(99), z.literal("deny")]) }).safeParse(body);
    if (!v.success) return fail(req, 400, "Tap a number or \"No, it's not me\".");
    try {
      return json(req, await decidePrompt(ctx, v.data.prompt, v.data.answer, "app"));
    } catch (e) {
      return fail(req, 400, errorMessage(e));
    }
  }

  if (route === "school") {
    const schoolId = String((body as { schoolId?: unknown }).schoolId ?? "");
    if (!ctx.allSchools.some((x) => x.id === schoolId)) return fail(req, 403, "You can't open that school.");
    await db.update(s.sessions).set({ activeSchoolId: schoolId }).where(eq(s.sessions.id, ctx.sessionId));
    return json(req, { ok: true });
  }

  if (route === "sync") {
    const v = syncBody.safeParse(body);
    if (!v.success) return fail(req, 400, "Nothing to sync.");
    const results: OpResult[] = [];
    // Applied in the order they were made on the device. Each one stands alone: one refusal doesn't stop the rest.
    for (const raw of v.data.ops) {
      const p = opSchema.safeParse(raw);
      const id = typeof (raw as { id?: unknown })?.id === "string" ? (raw as { id: string }).id : "unknown";
      if (!p.success) { results.push({ id, ok: false, message: "This change wasn't valid." }); continue; }
      const op = p.data;
      try {
        if (op.type === "attendance.mark") {
          if (!ctx.perms.has("attendance.mark")) throw new Forbidden("You can't mark attendance.");
          if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
          const r = await recordAttendance(ctx, { streamId: op.streamId, date: op.date, rows: op.rows.map((r) => ({ ...r, note: r.note })) });
          results.push({ id: op.id, ok: true, message: `Register saved for ${r.count} student${r.count === 1 ? "" : "s"}.${r.alertNote}` });
        } else {
          if (!ctx.perms.has("announce.send")) throw new Forbidden("You can't send announcements.");
          if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
          const title = await moderate(ctx, "announcement", op.title), text = await moderate(ctx, "announcement", op.body);
          const dup = await db.query.announcements.findFirst({ where: and(eq(s.announcements.schoolId, ctx.school.id), eq(s.announcements.title, title), eq(s.announcements.body, text), eq(s.announcements.createdBy, ctx.user.id)) });
          if (!dup) {
            const [a] = await db.insert(s.announcements).values({ schoolId: ctx.school.id, title, body: text, audience: op.audience, channels: ["app"], createdBy: ctx.user.id }).returning();
            await emit(ctx.school.id, "announcement.posted", { announcementId: a.id, audience: a.audience });
            await audit(ctx, "announcement.post", "announcement", a.id, { via: "app", audience: op.audience });
            await onAnnouncement(ctx, { title, body: text, audience: op.audience });
          }
          results.push({ id: op.id, ok: true, message: "Announcement posted." });
        }
      } catch (e) {
        results.push({ id: op.id, ok: false, message: errorMessage(e) });
      }
    }
    return json(req, { results });
  }

  return fail(req, 404, "Not found.");
}
