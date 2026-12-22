/* Logins for every student (C-EDU-052). Pure rules, tested in tests/student-login-rules.test.ts. */

/** Students without an email get this address so the account has one; nothing is ever sent to it (.invalid can't receive mail). */
export const PLACEHOLDER_DOMAIN = "students.educom.invalid";
export const isPlaceholderEmail = (email: string | null | undefined) => !!email && email.toLowerCase().endsWith(`@${PLACEHOLDER_DOMAIN}`);
export const placeholderEmail = (username: string) => `${username}@${PLACEHOLDER_DOMAIN}`;

const part = (v: string) => v.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/** school code + admission number, e.g. "MSS" and "ADM/2026/0012" make "mss.adm_2026_0012". Letters, digits, _ and . only. */
export function studentUsername(schoolCode: string, admissionNo: string) {
  const school = part(schoolCode) || "school";
  const adm = part(admissionNo) || "student";
  return `${school}.${adm}`.slice(0, 60);
}

/** What a person types to sign in: an email, or a username. */
export const looksLikeEmail = (v: string) => v.includes("@");

/** How an account shows its sign-in name: the username for students without an email, else the email. */
export const signInName = (u: { email: string; username?: string | null }) => isPlaceholderEmail(u.email) ? (u.username ?? u.email) : u.email;
