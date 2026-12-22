/* Payout accounts, identity checks and country clearance (C-EDU-048). Pure functions, no database. */

export const PAYOUT_METHODS = ["bank", "mtn_momo", "airtel_money"] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];
export const PAYOUT_METHOD_LABEL: Record<PayoutMethod, string> = { bank: "Bank account", mtn_momo: "MTN MoMo number", airtel_money: "Airtel Money number" };

/** Hours a changed account waits after its check before money can go to it. The first account can be used at once. */
export const CHANGE_WAIT_HOURS = 48;

type Account = { status: "pending" | "verified" | "rejected" | "replaced"; usableFrom: Date | null } | null;

/** Why a payout can't be released to this school now, or null. */
export function payoutBlocker(account: Account, now: Date): string | null {
  if (!account) return "The school has no payout account checked by EDUCOM yet.";
  if (account.status !== "verified") return "The school's payout account is waiting for EDUCOM's identity check.";
  if (account.usableFrom && account.usableFrom > now) {
    return `The school's payout account changed recently, so it can be used from ${account.usableFrom.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })}.`;
  }
  return null;
}

/** When a newly checked account can be used: at once if it is the school's first, otherwise after the wait. */
export const usableFromFor = (checkedAt: Date, hadVerifiedBefore: boolean) => (hadVerifiedBefore ? new Date(checkedAt.getTime() + CHANGE_WAIT_HOURS * 3600_000) : checkedAt);

/** "•••• 4321": the end of an account or phone number, for people who don't need the whole number. */
export function maskAccount(n: string) {
  const d = n.replace(/\s/g, "");
  return d.length <= 4 ? "••••" : `•••• ${d.slice(-4)}`;
}

/** Problems with a check before an account is approved, or null. The person checking can't be the one who asked. */
export function checkProblem(v: { requestedBy: string | null; checkerId: string; nameMatches: boolean; howConfirmed: string; registrationNo: string }): string | null {
  if (v.requestedBy && v.requestedBy === v.checkerId) return "Someone else must check an account you asked for.";
  if (!v.registrationNo.trim()) return "Record the school's registration or licence number you checked.";
  if (!v.nameMatches) return "Approve only when the name on the account matches the school (or its owners, as registered).";
  if (v.howConfirmed.trim().length < 10) return "Say how you confirmed the account with the school, for example a call to the head teacher on the number in the school's registration.";
  return null;
}

/** Real mobile money is used only in a country marked cleared; elsewhere the sandbox keeps payments pending for staff. */
export const paymentsClearedIn = (country: string, cleared: Set<string>) => cleared.has(country.toUpperCase());
