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
export function payReference(kind: "invoice" | "sms_credits" | "api_plan") {
  let out = "";
  for (let i = 0; i < 8; i++) out += ALPHABET[randomInt(32)];
  return `${kind === "sms_credits" ? "SMS" : kind === "api_plan" ? "API" : "PAY"}-${out}`;
}

/* API plans (C-EDU-079): how many API calls a school's keys may make in a Kampala day, and the monthly price EDUCOM sets.
 * A price of 0 on a paid plan = not for sale yet. The free plan is what every school has without paying. */
export type ApiPlanCode = "free" | "developer" | "business";
export const API_PLAN_LABEL: Record<ApiPlanCode, string> = { free: "Free", developer: "Developer", business: "Business" };
export type ApiPlans = Record<ApiPlanCode, { daily: number; price: number }>;
export const DEFAULT_API_PLANS: ApiPlans = { free: { daily: 5_000, price: 0 }, developer: { daily: 50_000, price: 0 }, business: { daily: 500_000, price: 0 } };
export const API_PLAN_DAYS = 30;

export function apiPlans(v: Partial<Record<ApiPlanCode, Partial<{ daily: number; price: number }>>> | null | undefined): ApiPlans {
  const out = { ...DEFAULT_API_PLANS };
  for (const k of Object.keys(DEFAULT_API_PLANS) as ApiPlanCode[]) {
    const d = Number(v?.[k]?.daily), p = Number(v?.[k]?.price);
    out[k] = {
      daily: Number.isFinite(d) ? Math.min(10_000_000, Math.max(100, Math.round(d))) : DEFAULT_API_PLANS[k].daily,
      price: k === "free" ? 0 : Number.isFinite(p) ? Math.min(10_000_000, Math.max(0, Math.round(p))) : 0,
    };
  }
  return out;
}

/** The plan a school is on now: a paid plan until its end, else free. */
export function currentApiPlan(api: { plan?: string; until?: string } | null | undefined, now = new Date()): { code: ApiPlanCode; until: Date | null } {
  if (api?.plan && api.until && (api.plan === "developer" || api.plan === "business") && new Date(api.until) > now) return { code: api.plan, until: new Date(api.until) };
  return { code: "free", until: null };
}

export function apiOrderProblem(code: string, plans: ApiPlans): string | null {
  if (code !== "developer" && code !== "business") return "Choose the Developer or Business plan.";
  if (plans[code].price <= 0) return `EDUCOM hasn't set a price for the ${API_PLAN_LABEL[code]} plan yet.`;
  return null;
}

/** A paid month runs on from the current end when it's the same plan; a different plan starts now and replaces the rest of the old one. */
export function apiPlanPeriod(current: { code: ApiPlanCode; until: Date | null }, bought: ApiPlanCode, now = new Date()): Date {
  const from = current.code === bought && current.until && current.until > now ? current.until : now;
  return new Date(from.getTime() + API_PLAN_DAYS * 86400_000);
}

/** The Kampala calendar day, as YYYY-MM-DD, that a call counts against. */
export const kampalaDay = (now = new Date()) => new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10);

export const PAY_STATUS_LABEL = { pending: "Waiting", paid: "Paid", failed: "Failed", cancelled: "Cancelled" } as const;
