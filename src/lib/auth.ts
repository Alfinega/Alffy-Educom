import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import {
  admin,
  emailOTP,
  haveIBeenPwned,
  twoFactor,
} from "better-auth/plugins";
import { accessControl, pluginRoles } from "@/lib/access";
import { db } from "@/lib/db";
import { otpEmail, sendMail } from "@/lib/mail";
import { writeAudit } from "@/lib/audit";

export const auth = betterAuth({
  appName: "Alffy Educom",
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      await sendMail({
        to: user.email,
        subject: "Reset your Alffy Educom password",
        html: `<p>Reset your password: <a href="${url}">${url}</a>. If you did not request this, ignore this email.</p>`,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendMail({
        to: user.email,
        subject: "Verify your Alffy Educom account",
        html: `<p>Welcome to Alffy Educom. Verify your account: <a href="${url}">${url}</a>.</p>`,
      });
    },
  },
  // Spec §6.2 triggers: 5 failed logins/2min → backoff; 50+ cross-IP → block.
  rateLimit: {
    enabled: true,
    customRules: {
      "/sign-in/email": { window: 120, max: 5 },
      "/sign-up/email": { window: 3600, max: 10 },
      "/forget-password": { window: 3600, max: 5 },
      "/email-otp/check-verification-otp": { window: 300, max: 5 },
      "/email-otp/send-verification-otp": { window: 300, max: 5 },
    },
  },
  user: {
    additionalFields: {
      institutionId: { type: "string", required: false },
      phone: { type: "string", required: false },
      isActive: { type: "boolean", defaultValue: true, required: false },
      requiresPasswordChange: {
        type: "boolean",
        defaultValue: false,
        required: false,
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        // Ban enforcement at session creation: banned users get no session.
        before: async (session) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { banned: true, banExpires: true },
          });
          if (
            user?.banned &&
            (!user.banExpires || user.banExpires > new Date())
          ) {
            throw new Error("Account is banned.");
          }
        },
        // System Master sessions are capped at 4 hours (break-glass mirror)
        // and every Master login is audit-logged as a privileged event.
        after: async (session) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { role: true, email: true },
          });
          if (user?.role !== "system_master") return;
          const cap = new Date(Date.now() + 4 * 3600000);
          if (session.expiresAt > cap) {
            await db.session.update({
              where: { id: session.id },
              data: { expiresAt: cap },
            });
          }
          await writeAudit({
            actorId: session.userId,
            action: "auth.signin",
            targetType: "user",
            targetId: session.userId,
            metadata: { privileged: true, email: user.email },
          });
        },
      },
    },
  },
  plugins: [
    // Breach-corpus screening (k-anonymity: only hash prefix leaves the server).
    haveIBeenPwned(),
    emailOTP({
      otpLength: 6,
      expiresIn: 300,
      sendVerificationOTP: async ({ email, otp }) => {
        const { subject, html } = otpEmail(otp);
        await sendMail({ to: email, subject, html });
      },
    }),
    // TOTP second factor. Passkeys (FIDO2-for-privileged) land when the
    // plugin ships; until then privileged roles must enroll TOTP (enforced
    // in the admin console + session guard).
    twoFactor({ issuer: "Alffy Educom" }),
    admin({
      defaultRole: "student",
      adminRoles: ["system_master", "system_admin"],
      // 30-minute non-renewable impersonation sessions (owner-locked).
      impersonationSessionDuration: 60 * 30,
      ac: accessControl,
      roles: pluginRoles,
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
