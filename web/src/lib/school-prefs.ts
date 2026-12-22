/* School branding, email and payment preferences (C-EDU-039). Pure, tested without a database. */
import type { SchoolSettings } from "@/db/schema";

export const DEFAULT_COLOUR = "#0b1f3a";
export const PAYMENT_METHODS = ["mtn_momo", "airtel_money", "bank", "cash"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const METHOD_LABEL: Record<PaymentMethod, string> = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", bank: "Bank deposit", cash: "Cash" };

const HEX = /^#[0-9a-f]{6}$/i;

/** The school's colour, or EDUCOM navy if none or not a #rrggbb colour. */
export const brandColour = (st: Pick<SchoolSettings, "branding">) => (st.branding?.colour && HEX.test(st.branding.colour) ? st.branding.colour.toLowerCase() : DEFAULT_COLOUR);

/** A colour is too light for white text when its relative luminance is above about 0.45. */
export function readableOnWhite(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b <= 0.45;
}

/** Display name and reply address for the school's emails. The sending address stays EDUCOM's, so mail isn't marked as spoofed. */
export function emailPrefs(school: { name: string; email: string | null; settings: Pick<SchoolSettings, "communication"> }) {
  const name = (school.settings.communication?.fromName || school.name).replace(/["<>\r\n]/g, "").trim().slice(0, 80);
  return { fromName: `${name} via EDUCOM`, replyTo: school.settings.communication?.replyTo || school.email || undefined };
}

/** Ways the school takes money; every way unless the school chose. */
export const methodsAccepted = (st: Pick<SchoolSettings, "payments">): PaymentMethod[] => {
  const m = (st.payments?.methods ?? []).filter((x): x is PaymentMethod => (PAYMENT_METHODS as readonly string[]).includes(x));
  return m.length ? m : [...PAYMENT_METHODS];
};

/** The welcome email for a new school's first admin. It never carries a password. */
export function welcomeEmail(v: { schoolName: string; code: string; adminName: string; signInUrl: string; trialEndsOn: string | null; newAccount: boolean }) {
  const steps = [
    "Check the school's details, colour and email settings in Settings.",
    "Add your other campuses, classes and departments if you have them.",
    "Import your learners from Excel in Bulk import, or add them one by one.",
    "Set your fee structure in Fees, then create the term's invoices.",
    "Add your staff in Add user, so each person gets their own sign-in.",
  ];
  const how = v.newAccount
    ? "EDUCOM will give you a temporary password separately. It is never sent by email. You choose your own password the first time you sign in."
    : "Sign in with the EDUCOM account you already have.";
  const trial = v.trialEndsOn ? `Your free trial runs until ${new Date(`${v.trialEndsOn}T12:00:00+03:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kampala" })}.` : "";
  const subject = `Welcome to EDUCOM, ${v.schoolName}`;
  const text = [`Hello ${v.adminName},`, "", `${v.schoolName} is set up on EDUCOM (school code ${v.code}), and you are its Institution Admin. ${trial}`.trim(), "", `Sign in at ${v.signInUrl}. ${how}`, "", "Good first steps:", ...steps.map((x, i) => `${i + 1}. ${x}`), "", "Reply to this email if you need help.", "", "The EDUCOM team"].join("\n");
  return { subject, text, steps, how, trial };
}
