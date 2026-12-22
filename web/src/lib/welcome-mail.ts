import "server-only";
import { emailLayout, escapeHtml, sendMail, teamInbox } from "./mail";
import { welcomeEmail } from "./school-prefs";

/** Sends the new school's first admin a welcome email with sign-in steps (C-EDU-039). Never includes a password. */
export async function sendWelcome(v: { schoolName: string; code: string; adminName: string; adminEmail: string; trialEndsOn: string | null; newAccount: boolean }) {
  const base = (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");
  const signInUrl = `${base}/login`;
  const w = welcomeEmail({ ...v, signInUrl });
  const html = emailLayout(`Welcome to EDUCOM, ${escapeHtml(v.schoolName)}`, [
    `Hello ${escapeHtml(v.adminName)},`,
    `${escapeHtml(v.schoolName)} is set up on EDUCOM (school code <b>${escapeHtml(v.code)}</b>), and you are its Institution Admin. ${escapeHtml(w.trial)}`,
    `<a href="${escapeHtml(signInUrl)}" style="display:inline-block;background:#0b1f3a;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">Sign in to EDUCOM</a>`,
    escapeHtml(w.how),
    `<b>Good first steps</b><br>${w.steps.map((x, i) => `${i + 1}. ${escapeHtml(x)}`).join("<br>")}`,
    "Reply to this email if you need help.",
  ]);
  return sendMail({ to: v.adminEmail, subject: w.subject, text: w.text, html, replyTo: teamInbox() || undefined });
}
