import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor, username } from "better-auth/plugins";
import { emailOTP } from "better-auth/plugins/email-otp";
import { magicLink } from "better-auth/plugins/magic-link";
import { passkey } from "@better-auth/passkey";
import { MAX_PASSKEYS, passkeyBlock, passkeyCount, passkeyRpId, takePasskeyIntent } from "./passkeys";
import { emailSignInBlock, findActiveUser, sendSignInCode, sendSignInLink } from "./email-sign-in";
import { haveIBeenPwned } from "better-auth/plugins/haveibeenpwned";
import { apiKey } from "@better-auth/api-key";
import { expo } from "@better-auth/expo";
import { AUTH_COOKIE_PREFIX, MOBILE_SCHEME } from "@educom/brain/auth";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hashPassword, verifyPassword } from "./password";
import { API_KEY_PREFIX } from "./api-scopes";
import { activeSanctions, loginBlock } from "./safety";
import { supportSignIn } from "./impersonation-plugin";
import { signInPrompts } from "./sign-in-prompt-plugin";
import { qrSignIn } from "./qr-sign-in-plugin";
import { afterSignIn, breakGlassUsed, ipBlockedReason, ipOf, noteFailedSignIn } from "./login-defence";
import { notify } from "./notifications";
import { blockedWhileImpersonating, SUPPORT_SESSION_REFUSAL } from "./impersonation-rules";

/**
 * All sign-in runs through Better Auth (spec update 2026-12-13): email + password, sessions, TOTP two-step
 * sign-in with backup codes, and developer API keys. EDUCOM rules are layered on with hooks:
 * account lockout, strikes 4-5, one login across schools (active school on the session) and the session limit.
 */

/** ASSUMPTION (spec 5.7 asks for slow-down + CAPTCHA, no CAPTCHA provider yet): 5 failures within 15 minutes lock the account for 15 minutes. */
const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60_000;
type U = typeof s.users.$inferSelect;

const lockedMsg = (u: U) => `Too many failed attempts. Try again after ${u.lockedUntil!.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" })}.`;
const findUser = (email: string) => db.query.users.findFirst({ where: and(eq(s.users.email, email.trim().toLowerCase()), isNull(s.users.deletedAt)) });
const findByUsername = (name: string) => db.query.users.findFirst({ where: and(eq(s.users.username, name.trim().toLowerCase()), isNull(s.users.deletedAt)) });
/** The person a password sign-in is for: by email, or by username for students without one (C-EDU-052). */
async function signInUser(ctx: { path: string; body?: unknown }) {
  const b = (ctx.body ?? {}) as { email?: string; username?: string };
  if (ctx.path === SIGN_IN_USERNAME) return b.username ? findByUsername(String(b.username)) : undefined;
  return b.email ? findUser(String(b.email)) : undefined;
}

async function logAudit(userId: string | null, schoolId: string | null, action: string, meta: Record<string, unknown> = {}) {
  await db.insert(s.auditLogs).values({ userId, schoolId, action, entity: "user", entityId: userId, meta });
}

export async function recordFailure(u: U) {
  const fresh = u.firstFailedAt && Date.now() - u.firstFailedAt.getTime() < WINDOW_MS;
  const fails = fresh ? u.failedLogins + 1 : 1;
  await db.update(s.users).set({
    failedLogins: fails, firstFailedAt: fresh ? u.firstFailedAt : new Date(),
    lockedUntil: fails >= MAX_FAILS ? new Date(Date.now() + WINDOW_MS) : null,
  }).where(eq(s.users.id, u.id));
  await logAudit(u.id, null, fails >= MAX_FAILS ? "auth.locked" : "auth.failed", { fails });
}

/** The first school this person may work in (skipping schools where they are locked out). */
export async function defaultSchool(userId: string, systemRole: string | null) {
  const locked = new Set((await activeSanctions(userId)).filter((x) => x.level >= 4).map((x) => x.schoolId));
  const ms = await db.select({ schoolId: s.memberships.schoolId }).from(s.memberships).where(eq(s.memberships.userId, userId));
  const m = ms.find((x) => !locked.has(x.schoolId));
  return m?.schoolId ?? (systemRole ? (await db.query.schools.findFirst())?.id ?? null : null);
}

const SIGN_IN = "/sign-in/email";
const SIGN_IN_USERNAME = "/sign-in/username";
/** Every route that signs someone in or starts doing so: refused from blocked networks (C-EDU-054). */
const SIGN_IN_PATHS = ["/sign-in/", "/magic-link/verify", "/email-otp/send-verification-otp", "/passkey/generate-authenticate-options", "/passkey/verify-authentication", "/two-factor/verify-", "/educom/qr/start", "/educom/qr/finish", "/educom/prompt/"];
/** Where a wrong password or code counts toward blocking the address. */
const FAILURE_PATHS = ["/sign-in/email", "/sign-in/username", "/sign-in/email-otp", "/two-factor/verify-", "/passkey/verify-authentication"];
/** How the magic-link plugin stores a token when storeToken is "hashed": SHA-256, base64url without padding (identifier "magic-link:<hash>"). */
const hashToken = async (token: string) => createHash("sha256").update(token).digest("base64url");
/** Signing in with an emailed code or link (C-EDU-050): the step that uses the code or link. */
const EMAIL_SIGN_IN = new Set(["/sign-in/email-otp", "/magic-link/verify"]);
/** Passkeys (C-EDU-051). Adding one needs the password confirmed in the last few minutes, by whatever route it is called. */
const PASSKEY_REGISTER_OPTIONS = "/passkey/generate-register-options";
const PASSKEY_ADDED = "/passkey/verify-registration";
const PASSKEY_REMOVED = "/passkey/delete-passkey";

export const auth = betterAuth({
  appName: "EDUCOM",
  // Two-step sign-in is TOTP from an authenticator app (plus backup codes) only, for now (person's decision 2026-12-13).
  // The two-factor plugin's code-by-message endpoints stay switched off: no SMS, phone or email codes.
  // "/is-username-available" would let anyone check which student usernames exist (C-EDU-052).
  disabledPaths: ["/two-factor/send-otp", "/two-factor/verify-otp", "/is-username-available"],
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [
    "https://educom.alfinega.com",
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
    ...(process.env.VERCEL_BRANCH_URL ? [`https://${process.env.VERCEL_BRANCH_URL}`] : []),
    ...(process.env.NODE_ENV !== "production" ? ["http://localhost:3000"] : []),
    // The mobile app (see mobile/). exp:// is Expo Go while the app is in development.
    `${MOBILE_SCHEME}://`,
    "exp://",
    // The desktop app (see desktop/) loads this site itself, so it needs no entry here.
  ],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { users: s.users, sessions: s.sessions, accounts: s.accounts, verifications: s.verifications, twoFactors: s.twoFactors, apiKeys: s.apiKeys, rateLimits: s.rateLimits, passkeys: s.passkeys },
  }),
  advanced: {
    cookiePrefix: AUTH_COOKIE_PREFIX,
    database: { generateId: () => crypto.randomUUID() }, // users.id is a uuid column
    ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] },
  },
  user: { modelName: "users" },
  account: { modelName: "accounts" },
  verification: { modelName: "verifications" },
  session: {
    modelName: "sessions",
    fields: { ipAddress: "ip" },
    expiresIn: 60 * 60 * 12, // 12 hours, as before
    updateAge: 60 * 60,
    additionalFields: {
      activeSchoolId: { type: "string", required: false, input: false },
      lastSeenAt: { type: "date", required: false, input: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true, // schools create accounts; there is no public sign-up
    minPasswordLength: 12, // spec 5.3
    maxPasswordLength: 200,
    // Keep the existing scrypt format so every password set before Better Auth still works.
    password: { hash: hashPassword, verify: ({ hash, password }) => verifyPassword(password, hash) },
    revokeSessionsOnPasswordReset: true,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    modelName: "rateLimits",
    window: 60,
    max: 100,
    customRules: { [SIGN_IN]: { window: 60, max: 10 }, [SIGN_IN_USERNAME]: { window: 60, max: 10 }, "/email-otp/send-verification-otp": { window: 60, max: 3 }, "/sign-in/email-otp": { window: 60, max: 5 }, "/sign-in/magic-link": { window: 60, max: 3 }, "/magic-link/verify": { window: 60, max: 10 }, "/two-factor/*": { window: 60, max: 10 }, "/educom/prompt/*": { window: 60, max: 60 }, "/educom/qr/*": { window: 60, max: 60 } },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const u = await db.query.users.findFirst({ where: eq(s.users.id, session.userId) });
          if (!u) return false;
          // A support session arrives with the school of the approved request already set.
          const preset = (session as { activeSchoolId?: string | null }).activeSchoolId;
          if (preset) return { data: { ...session, lastSeenAt: new Date() } };
          const schoolId = await defaultSchool(u.id, u.systemRole);
          if (!schoolId) throw new APIError("FORBIDDEN", { message: "Your account isn't linked to a school yet." });
          return { data: { ...session, activeSchoolId: schoolId, lastSeenAt: new Date() } };
        },
        after: async (session, actx) => {
          // A support session is not the user signing in: it doesn't count toward their device limit or
          // reset their lockout, and is logged as impersonation.started by the plugin.
          if ((session as { impersonatedBy?: string | null }).impersonatedBy) return;
          const u = await db.query.users.findFirst({ where: eq(s.users.id, session.userId) });
          const sid = (session as { activeSchoolId?: string }).activeSchoolId ?? null;
          const school = sid ? await db.query.schools.findFirst({ where: eq(s.schools.id, sid) }) : null;
          // Session limit: keep the newest N, end the rest.
          const mine = await db.select({ id: s.sessions.id }).from(s.sessions).where(and(eq(s.sessions.userId, session.userId), isNull(s.sessions.impersonatedBy))).orderBy(desc(s.sessions.createdAt));
          const max = school?.settings.security?.maxSessions ?? 5;
          if (mine.length > max) await db.delete(s.sessions).where(inArray(s.sessions.id, mine.slice(max).map((x) => x.id)));
          const ua = (session as { userAgent?: string | null }).userAgent ?? null;
          const ip = (session as { ipAddress?: string | null; ip?: string | null }).ipAddress ?? (session as { ip?: string | null }).ip ?? null;
          // C-EDU-054: device and distance checks run before lastLoginAt moves, and tell the person only about new devices, new countries or impossible travel.
          const seen = await afterSignIn(session.userId, actx, ua, ip).catch((e) => { console.error("[sign-in checks]", e); return undefined; });
          await db.update(s.users).set({ failedLogins: 0, firstFailedAt: null, lockedUntil: null, lastLoginAt: new Date() }).where(eq(s.users.id, session.userId));
          // The one-hour limit on a break-glass session is enforced in getCtx (lib/auth.ts), because Better Auth refreshes expiry by itself (C-EDU-055).
          if (u?.breakGlass) await breakGlassUsed(u, ip);
          await logAudit(session.userId, sid, "auth.login", { mfa: !!u?.twoFactorEnabled, newDevice: seen?.isNewDevice ?? null, travel: seen?.travel ?? null });
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (SIGN_IN_PATHS.some((p) => ctx.path.startsWith(p))) {
        const blocked = await ipBlockedReason(ipOf(ctx));
        if (blocked) throw new APIError("FORBIDDEN", { message: blocked });
      }
      if (blockedWhileImpersonating(ctx.path)) {
        const found = await getSessionFromCtx(ctx).catch(() => null);
        if ((found?.session as { impersonatedBy?: string | null } | undefined)?.impersonatedBy) throw new APIError("FORBIDDEN", { message: SUPPORT_SESSION_REFUSAL });
      }
      if (ctx.path === PASSKEY_REGISTER_OPTIONS) {
        const found = await getSessionFromCtx(ctx).catch(() => null);
        if (!found) throw new APIError("UNAUTHORIZED", { message: "Sign in first." });
        if (await passkeyCount(found.user.id) >= MAX_PASSKEYS) throw new APIError("FORBIDDEN", { message: `You already have ${MAX_PASSKEYS} passkeys. Remove one first.` });
        if (!(await takePasskeyIntent(found.user.id))) throw new APIError("FORBIDDEN", { message: "Confirm your password first, then add the passkey within 5 minutes." });
        return;
      }
      if (EMAIL_SIGN_IN.has(ctx.path)) {
        // Checked again when the code or link is used: the account may have been locked, or set up two-step sign-in, since.
        const email = String((ctx.body as { email?: string } | undefined)?.email ?? "");
        const token = String((ctx.query as { token?: string } | undefined)?.token ?? "");
        let u = email ? await findActiveUser(email) : undefined;
        if (!u && token) {
          const v = await ctx.context.internalAdapter.findVerificationValue(`magic-link:${await hashToken(token)}`).catch(() => null);
          const who = v ? (JSON.parse(v.value) as { email?: string }).email : undefined;
          u = who ? await findActiveUser(who) : undefined;
        }
        const why = u ? await emailSignInBlock(u) : null;
        if (why) throw new APIError("FORBIDDEN", { message: why });
        return;
      }
      // Usernames are given by the school (school code and admission number); people can't change their own.
      if (ctx.path === "/update-user" && ctx.body && typeof ctx.body === "object" && ("username" in ctx.body || "displayUsername" in ctx.body))
        throw new APIError("FORBIDDEN", { message: "Usernames are set by the school." });
      if (ctx.path !== SIGN_IN && ctx.path !== SIGN_IN_USERNAME) return;
      const u = await signInUser(ctx);
      if (u?.lockedUntil && u.lockedUntil > new Date()) throw new APIError("FORBIDDEN", { message: lockedMsg(u) });
      if (u) {
        const blocked = await loginBlock(u.id, u.systemRole);
        if (blocked) throw new APIError("FORBIDDEN", { message: blocked });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if ((ctx.path === PASSKEY_ADDED || ctx.path === PASSKEY_REMOVED) && !(ctx.context.returned instanceof APIError)) {
        const found = await getSessionFromCtx(ctx).catch(() => null);
        if (found) {
          const added = ctx.path === PASSKEY_ADDED;
          const sid = (found.session as { activeSchoolId?: string | null }).activeSchoolId ?? null;
          await logAudit(found.user.id, sid, added ? "account.passkey_added" : "account.passkey_removed");
          await notify(found.user.id, added
            ? { kind: "security", title: "A passkey was added to your account", body: "It can sign in to EDUCOM with that device's fingerprint, face or PIN. If this wasn't you, remove it and change your password.", href: "/account" }
            : { kind: "security", title: "A passkey was removed from your account", body: "If this wasn't you, change your password now.", href: "/account" });
        }
        return;
      }
      const failed = ctx.context.returned instanceof APIError && (ctx.context.returned.status === "UNAUTHORIZED" || (ctx.path === "/sign-in/email-otp" && ctx.context.returned.status === "BAD_REQUEST"));
      if (!failed) return;
      if (FAILURE_PATHS.some((p) => ctx.path.startsWith(p))) await noteFailedSignIn(ipOf(ctx));
      if (ctx.path === SIGN_IN || ctx.path === SIGN_IN_USERNAME) {
        const u = await signInUser(ctx);
        if (u) await recordFailure(u);
      }
    }),
  },
  plugins: [
    // Lets the mobile app sign in: reads its origin header and hands the session cookie back to it.
    expo(),
    // Spec 5.3: refuse passwords found in known breaches. Only the first 5 characters of the password's SHA-1 leave EDUCOM.
    haveIBeenPwned({ enabled: process.env.PASSWORD_BREACH_CHECK !== "off", customPasswordCompromisedMessage: "That password has appeared in a data breach elsewhere. Choose a different one." }),
    twoFactor({
      issuer: "EDUCOM",
      schema: { twoFactor: { modelName: "twoFactors" }, user: { fields: { twoFactorEnabled: "twoFactorEnabled" } } },
      backupCodeOptions: { amount: 10, length: 10 },
      // Same rule as passwords: 5 wrong codes lock two-step sign-in for 15 minutes.
      accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 15 * 60 },
    }),
    apiKey({
      schema: { apikey: { modelName: "apiKeys" } },
      defaultPrefix: API_KEY_PREFIX,
      apiKeyHeaders: ["x-api-key"],
      enableMetadata: true,
      requireName: true,
      // Keys made through the raw HTTP endpoint get no scopes; schools issue scoped keys from the Developers screen.
      permissions: { defaultPermissions: {} },
      rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 120 },
      keyExpiration: { defaultExpiresIn: null },
    }),
    // C-EDU-050: sign in with a code or a link sent by email, for people without two-step sign-in. No new accounts this way.
    emailOTP({ disableSignUp: true, otpLength: 6, expiresIn: 10 * 60, allowedAttempts: 3, storeOTP: "hashed",
      sendVerificationOTP: async ({ email, otp, type }) => { if (type === "sign-in") await sendSignInCode(email, otp); } }),
    magicLink({ disableSignUp: true, expiresIn: 10 * 60, storeToken: "hashed", sendMagicLink: async ({ email, token }) => { await sendSignInLink(email, token); } }),
    // C-EDU-052: students without an email sign in with a username the school gives them. No sign-up with it.
    username({ minUsernameLength: 3, maxUsernameLength: 64 }),
    // C-EDU-051: passkeys. The device's own lock is required every time, so a passkey counts as two-step sign-in.
    passkey({
      rpID: passkeyRpId(),
      rpName: "EDUCOM",
      schema: { passkey: { modelName: "passkeys" } },
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      authentication: {
        afterVerification: async ({ clientData }) => {
          const pk = await db.query.passkeys.findFirst({ where: eq(s.passkeys.credentialID, clientData.id) });
          const why = pk ? await passkeyBlock(pk.userId) : "That passkey isn't known to EDUCOM.";
          if (why) throw new APIError("FORBIDDEN", { message: why });
          await db.update(s.passkeys).set({ lastUsedAt: new Date() }).where(eq(s.passkeys.id, pk!.id));
        },
      },
    }),
    qrSignIn(), // C-EDU-053: sign in on a computer by scanning a QR code with a phone that is already signed in
    signInPrompts(), // "Is it you?" on the person's other signed-in devices, as a second step
    supportSignIn(), // impersonation under decision 18 (two approvals, reason, time limit, audit)
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;
