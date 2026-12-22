/* Paying EDUCOM (C-EDU-047). Pure functions, no database. */
import { randomInt } from "node:crypto";
import { vatSplit, type VatSettings } from "./billing-rules";

/** EDUCOM's price for SMS credits (platform_settings "sms"). 0 = not set yet, so schools can't buy credits. Prices follow
 *  the VAT setting for plans: before VAT (VAT added) or already including it. */
export type SmsPrice = { pricePerCredit: number; minCredits: number };
export const DEFAULT_SMS_PRICE: SmsPrice = { pricePerCredit: 0, minCredits: 100 };

export function smsPrice(v: Partial<SmsPrice> | null | undefined): SmsPrice {
  const p = Number(v?.pricePerCredit), m = Number(v?.minCredits);
  return {
    pricePerCredit: Number.isFinite(p) ? Math.min(1000, Math.max(0, Math.round(p))) : 0,
    minCredits: Number.isFinite(m) ? Math.min(100_000, Math.max(1, Math.round(m))) : DEFAULT_SMS_PRICE.minCredits,
  };
}

/** Suggested packs shown to schools; any whole number from the minimum up to 100,000 is allowed. */
export const SMS_PACKS = [500, 1000, 5000, 10000] as const;
export const MAX_CREDITS = 100_000;

/** What an order of credits costs, in whole UGX. */
export function smsOrderTotal(credits: number, price: SmsPrice, vat: VatSettings) {
  return vatSplit(credits * price.pricePerCredit, vat);
}

/** Why an order can't be placed, or null. */
export function smsOrderProblem(credits: number, price: SmsPrice): string | null {
  if (price.pricePerCredit <= 0) return "EDUCOM hasn't set a price for SMS credits yet.";
  if (!Number.isInteger(credits) || credits < price.minCredits || credits > MAX_CREDITS) return `Order between ${price.minCredits.toLocaleString("en-GB")} and ${MAX_CREDITS.toLocaleString("en-GB")} credits.`;
  return null;
}

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** A reference the school quotes when it pays, e.g. SMS-7K2Q9M4X. 40 bits, checked unique by the database. */
export function payReference(kind: "invoice" | "sms_credits") {
  let out = "";
  for (let i = 0; i < 8; i++) out += ALPHABET[randomInt(32)];
  return `${kind === "sms_credits" ? "SMS" : "PAY"}-${out}`;
}

export const PAY_STATUS_LABEL = { pending: "Waiting", paid: "Paid", failed: "Failed", cancelled: "Cancelled" } as const;
