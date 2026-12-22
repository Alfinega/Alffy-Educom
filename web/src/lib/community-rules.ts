/* Pure rules for wallets, the marketplace and chat, kept free of the database so they can be tested. */

export type PurchaseState =
  | "PENDING" | "AUTHORISED" | "CAPTURED" | "DELIVERY_CONFIRMED" | "SETTLED"
  | "DISPUTED" | "DISPUTE_RESOLVED_BUYER" | "DISPUTE_RESOLVED_SELLER" | "REFUND_INITIATED" | "REFUNDED" | "CANCELLED" | "VOIDED";

/** Allowed moves (spec 5.1 and the settled contradictions). No state can be skipped. */
export const TRANSITIONS: Record<PurchaseState, PurchaseState[]> = {
  PENDING: ["AUTHORISED", "VOIDED"], // waiting for a parent's approval, or for funds
  AUTHORISED: ["CAPTURED", "VOIDED"],
  CAPTURED: ["DELIVERY_CONFIRMED", "DISPUTED", "CANCELLED"], // money held in escrow
  DELIVERY_CONFIRMED: ["SETTLED"],
  SETTLED: [],
  DISPUTED: ["DISPUTE_RESOLVED_BUYER", "DISPUTE_RESOLVED_SELLER"],
  DISPUTE_RESOLVED_BUYER: ["REFUND_INITIATED", "DISPUTE_RESOLVED_SELLER"], // the second only when an appeal overturns the decision (C-EDU-075)
  DISPUTE_RESOLVED_SELLER: ["SETTLED", "DISPUTE_RESOLVED_BUYER"],
  REFUND_INITIATED: ["REFUNDED"],
  REFUNDED: [],
  CANCELLED: [],
  VOIDED: [],
};
export const canMove = (from: PurchaseState, to: PurchaseState) => TRANSITIONS[from].includes(to);

/** Assumption: peer sellers inside a school pay the Individual Creator fee, 5%, rounded to the nearest shilling. */
export const FEE_PCT = 5;
export const feeOf = (amount: number) => Math.floor((amount * FEE_PCT + 50) / 100);

/** Hours a buyer has to confirm or dispute after the seller hands an item over; then it confirms itself. */
export const AUTO_CONFIRM_HOURS = 48;
/** Hours a seller has to answer a dispute; no answer means the buyer wins. */
export const SELLER_RESPONSE_HOURS = 48;

export function ageOn(dob: string, now = new Date()): number {
  const d = new Date(`${dob}T00:00:00Z`);
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

/** Decision 12: under 13 can't sell; 13–17 only with a parent's consent and every listing reviewed first; 18+ sells normally. */
export function sellerRule(age: number | null, parentAllowed: boolean): { ok: boolean; review: boolean; reason?: string } {
  if (age == null || age >= 18) return { ok: true, review: false };
  if (age < 13) return { ok: false, review: false, reason: "Students under 13 can't sell on the marketplace." };
  if (!parentAllowed) return { ok: false, review: false, reason: "A parent needs to allow selling from your wallet page first." };
  return { ok: true, review: true };
}

/** Can a wallet pay this now? Returns a reason when not, or "approval" when a parent must approve first. */
export function spendCheck(w: { balance: number; frozen: boolean; dailyLimit: number | null; approveAbove: number | null; spentToday: number }, amount: number): "ok" | "approval" | string {
  if (w.frozen) return "This wallet is frozen.";
  if (amount > w.balance) return "Not enough money in the wallet. Ask a parent to top up.";
  if (w.dailyLimit != null && w.spentToday + amount > w.dailyLimit) return `That's over today's spending limit of UGX ${w.dailyLimit.toLocaleString("en-UG")}.`;
  if (w.approveAbove != null && amount > w.approveAbove) return "approval";
  return "ok";
}

export type ChatPerson = { userId: string; role: "institution_admin" | "hod" | "staff" | "student" | "parent"; minor?: boolean };
export type ChatLinks = {
  /** The staff member teaches the student (or HOD over their subject). */
  teaches: boolean;
  /** The staff member teaches one of the parent's children. */
  teachesChildOf: boolean;
  /** Two students in the same class this year. */
  sameClass: boolean;
};

/**
 * Who may start a direct chat with whom (spec: messaging limited by role; strangers limited for under-18s).
 * Admins reach everyone; staff reach staff; teachers reach the students they teach and those students' parents;
 * students reach classmates; parents and students never message other families' adults.
 */
export function canStartChat(a: ChatPerson, b: ChatPerson, links: ChatLinks): boolean {
  if (a.userId === b.userId) return false;
  const staff = (r: ChatPerson["role"]) => r === "staff" || r === "hod";
  if (a.role === "institution_admin" || b.role === "institution_admin") return true;
  if (staff(a.role) && staff(b.role)) return true;
  const pair = (x: ChatPerson["role"], y: ChatPerson["role"]) => (a.role === x && b.role === y) || (a.role === y && b.role === x);
  if (pair("staff", "student") || pair("hod", "student")) return links.teaches;
  if (pair("staff", "parent") || pair("hod", "parent")) return links.teachesChildOf;
  if (a.role === "student" && b.role === "student") return links.sameClass;
  return false;
}

export const directKey = (schoolId: string, a: string, b: string) => [schoolId, ...[a, b].sort()].join(":");

export const STATE_LABEL: Record<PurchaseState, string> = {
  PENDING: "Waiting for a parent", AUTHORISED: "Authorised", CAPTURED: "Paid, held in escrow", DELIVERY_CONFIRMED: "Received", SETTLED: "Complete",
  DISPUTED: "Problem raised", DISPUTE_RESOLVED_BUYER: "Decided for buyer", DISPUTE_RESOLVED_SELLER: "Decided for seller", REFUND_INITIATED: "Refunding", REFUNDED: "Refunded", CANCELLED: "Cancelled", VOIDED: "Not paid",
};
