import { randomUUID } from "node:crypto";
import { countryOf } from "./currency";

/**
 * Mobile money collection (MTN MoMo and Airtel Money, Uganda). Each provider is switched on only by its environment
 * variables; without them EDUCOM uses the sandbox adapter, which returns a reference and leaves the payment pending
 * until staff confirm it. Taking real money also needs EDUCOM's collection route settled (decision 14: a Bank of
 * Uganda licence or a licensed partner's collection account); the adapters only call the providers' published APIs.
 *
 * Provider callbacks are never trusted on their own: /api/payments/{mtn,airtel}/callback asks the provider for the
 * transaction's status before anything is marked paid (see checkStatus).
 */
export type PayStatus = { status: "SUCCESSFUL" | "FAILED" | "PENDING"; amount: number | null };

export interface CollectionProvider {
  name: "sandbox" | "mtn_momo" | "airtel_money";
  requestToPay(input: { amount: number; currency: string; phone: string; reference: string; country?: string }): Promise<{ providerRef: string }>;
  checkStatus?(providerRef: string): Promise<PayStatus>;
}

export const sandboxProvider: CollectionProvider = {
  name: "sandbox",
  async requestToPay() {
    return { providerRef: `SBX-${randomUUID()}` };
  },
};

const env = (k: string) => process.env[k]?.trim() || "";
const appUrl = () => env("BETTER_AUTH_URL") || "https://educom.alfinega.com";
/** "+256772000001" → "256772000001" (MTN) or "772000001" (Airtel). */
export const msisdn = (phone: string) => phone.replace(/\D/g, "").replace(/^0/, "256");
/** The national part of a number, without the country's dialling code (C-EDU-080: not only Uganda's). */
export const localMsisdn = (phone: string, country = "UG") => {
  const dial = countryOf(country)?.dial ?? "256";
  const d = msisdn(phone);
  return d.startsWith(dial) ? d.slice(dial.length) : d;
};

async function json(res: Response, what: string) {
  if (!res.ok) throw new Error(`${what} failed: HTTP ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

/* ── MTN MoMo Collections (MoMo Open API) ──
   MTN_MOMO_BASE_URL (default https://proxy.momoapi.mtn.com), MTN_MOMO_TARGET_ENV (Uganda production: mtnuganda;
   sandbox: sandbox), MTN_MOMO_SUBSCRIPTION_KEY, MTN_MOMO_API_USER, MTN_MOMO_API_KEY. */
export const mtnConfigured = () => !!(env("MTN_MOMO_SUBSCRIPTION_KEY") && env("MTN_MOMO_API_USER") && env("MTN_MOMO_API_KEY") && env("MTN_MOMO_TARGET_ENV"));

let mtnToken: { value: string; until: number } | null = null;
async function mtnAuth() {
  if (mtnToken && mtnToken.until > Date.now() + 60_000) return mtnToken.value;
  const base = env("MTN_MOMO_BASE_URL") || "https://proxy.momoapi.mtn.com";
  const r = await json(await fetch(`${base}/collection/token/`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${env("MTN_MOMO_API_USER")}:${env("MTN_MOMO_API_KEY")}`).toString("base64")}`, "Ocp-Apim-Subscription-Key": env("MTN_MOMO_SUBSCRIPTION_KEY") },
  }), "MTN token");
  mtnToken = { value: r.access_token, until: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
  return mtnToken.value;
}
const mtnHeaders = async () => ({
  authorization: `Bearer ${await mtnAuth()}`, "Ocp-Apim-Subscription-Key": env("MTN_MOMO_SUBSCRIPTION_KEY"), "X-Target-Environment": env("MTN_MOMO_TARGET_ENV"),
});

export const mtnProvider: CollectionProvider = {
  name: "mtn_momo",
  async requestToPay({ amount, currency, phone, reference }) {
    const base = env("MTN_MOMO_BASE_URL") || "https://proxy.momoapi.mtn.com";
    const id = randomUUID();
    const res = await fetch(`${base}/collection/v1_0/requesttopay`, {
      method: "POST",
      headers: { ...(await mtnHeaders()), "content-type": "application/json", "X-Reference-Id": id, "X-Callback-Url": `${appUrl()}/api/payments/mtn/callback` },
      body: JSON.stringify({ amount: String(amount), currency, externalId: `MTN-${id}`, payer: { partyIdType: "MSISDN", partyId: msisdn(phone) }, payerMessage: "EDUCOM payment", payeeNote: reference.slice(0, 40) }),
    });
    if (res.status !== 202) throw new Error(`MTN request to pay failed: HTTP ${res.status}`);
    return { providerRef: `MTN-${id}` };
  },
  async checkStatus(providerRef) {
    const base = env("MTN_MOMO_BASE_URL") || "https://proxy.momoapi.mtn.com";
    const r = await json(await fetch(`${base}/collection/v1_0/requesttopay/${providerRef.replace(/^MTN-/, "")}`, { headers: await mtnHeaders() }), "MTN status");
    const status = r.status === "SUCCESSFUL" ? "SUCCESSFUL" : r.status === "FAILED" || r.status === "REJECTED" || r.status === "TIMEOUT" ? "FAILED" : "PENDING";
    return { status, amount: r.amount != null ? Number(r.amount) : null };
  },
};

/* ── Airtel Money Collections (Airtel Africa Open API) ──
   AIRTEL_BASE_URL (production https://openapi.airtel.africa, staging https://openapiuat.airtel.africa),
   AIRTEL_CLIENT_ID, AIRTEL_CLIENT_SECRET. Country UG, currency UGX. */
export const airtelConfigured = () => !!(env("AIRTEL_CLIENT_ID") && env("AIRTEL_CLIENT_SECRET"));

let airtelToken: { value: string; until: number } | null = null;
async function airtelAuth() {
  if (airtelToken && airtelToken.until > Date.now() + 60_000) return airtelToken.value;
  const base = env("AIRTEL_BASE_URL") || "https://openapi.airtel.africa";
  const r = await json(await fetch(`${base}/auth/oauth2/token`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: env("AIRTEL_CLIENT_ID"), client_secret: env("AIRTEL_CLIENT_SECRET"), grant_type: "client_credentials" }),
  }), "Airtel token");
  airtelToken = { value: r.access_token, until: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
  return airtelToken.value;
}

/** The country an Airtel reference was made in: uppercase letters after "AIR" (Ugandan references are lowercase hex). */
export const airtelCountry = (ref: string) => {
  const m = /^AIR([A-Z]{2})/.exec(ref);
  return m && countryOf(m[1]) ? m[1] : "UG";
};

export const airtelProvider: CollectionProvider = {
  name: "airtel_money",
  async requestToPay({ amount, currency, phone, reference, country = "UG" }) {
    const base = env("AIRTEL_BASE_URL") || "https://openapi.airtel.africa";
    // Ugandan references stay as they were; elsewhere the country code rides in the reference so a status check knows it.
    const hex = randomUUID().replace(/-/g, "");
    const id = country === "UG" ? `AIR${hex.slice(0, 20)}` : `AIR${country}${hex.slice(0, 18)}`;
    const r = await json(await fetch(`${base}/merchant/v2/payments/`, {
      method: "POST",
      headers: { authorization: `Bearer ${await airtelAuth()}`, "content-type": "application/json", "X-Country": country, "X-Currency": currency },
      body: JSON.stringify({ reference: reference.slice(0, 40), subscriber: { country, currency, msisdn: localMsisdn(phone, country) }, transaction: { amount, country, currency, id } }),
    }), "Airtel payment");
    if (r?.status?.success === false) throw new Error(`Airtel payment refused: ${r.status.code ?? ""}`);
    return { providerRef: id };
  },
  async checkStatus(providerRef) {
    const base = env("AIRTEL_BASE_URL") || "https://openapi.airtel.africa";
    const r = await json(await fetch(`${base}/standard/v1/payments/${providerRef}`, {
      headers: { authorization: `Bearer ${await airtelAuth()}`, "X-Country": airtelCountry(providerRef), "X-Currency": countryOf(airtelCountry(providerRef))?.currency ?? "UGX" },
    }), "Airtel status");
    const code = r?.data?.transaction?.status;
    return { status: code === "TS" ? "SUCCESSFUL" : code === "TF" ? "FAILED" : "PENDING", amount: null };
  },
};

export function providerFor(method: "mtn_momo" | "airtel_money"): CollectionProvider {
  if (method === "mtn_momo" && mtnConfigured()) return mtnProvider;
  if (method === "airtel_money" && airtelConfigured()) return airtelProvider;
  return sandboxProvider;
}

/** Which provider issued a reference, from its prefix. */
export function providerOfRef(ref: string): CollectionProvider {
  if (ref.startsWith("MTN-")) return mtnProvider;
  if (ref.startsWith("AIR")) return airtelProvider;
  return sandboxProvider;
}
