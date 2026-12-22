/* Approved providers, outgoing webhooks and the government access channel (C-EDU-057). Pure rules, tested in tests/integrations-rules.test.ts. */
import { createHmac } from "node:crypto";
import { API_SCOPES, type ApiScope } from "./api-scopes";
import { ipInCidr } from "./login-defence-rules";

/** Events a school can be told about, and the API scope a provider needs to receive each one. */
export const WEBHOOK_EVENTS = {
  "student.enrolled": { label: "A student is enrolled", scope: "students:read" },
  "payment.cleared": { label: "A fee payment clears", scope: "fees:read" },
  "results.published": { label: "Results are published", scope: "results:read" },
  "announcement.posted": { label: "An announcement is posted", scope: "announcements:read" },
} as const satisfies Record<string, { label: string; scope: ApiScope }>;
export type WebhookEvent = keyof typeof WEBHOOK_EVENTS;
export const EVENT_IDS = Object.keys(WEBHOOK_EVENTS) as WebhookEvent[];
export const isScope = (v: string): v is ApiScope => v in API_SCOPES;

/** Events a provider may receive with the scopes a school gave it. */
export const eventsFor = (scopes: readonly string[]) => EVENT_IDS.filter((e) => scopes.includes(WEBHOOK_EVENTS[e].scope));

const PRIVATE = ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.168.0.0/16", "198.18.0.0/15", "224.0.0.0/4", "240.0.0.0/4",
  "::/128", "::1/128", "::ffff:0:0/96", "64:ff9b::/96", "fc00::/7", "fe80::/10", "ff00::/8"];
/** Addresses inside a private, local or reserved network, which webhooks must never reach. */
export const isPrivateIp = (ip: string) => PRIVATE.some((c) => ipInCidr(ip.replace(/^\[|\]$/g, ""), c));

/** Why a webhook address can't be used, or null. The address is checked again after the name is looked up, before each send. */
export function urlProblem(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return "Enter a full address starting with https://"; }
  if (u.protocol !== "https:") return "Webhook addresses must start with https://";
  if (u.username || u.password) return "Leave the user name and password out of the address.";
  if (u.port && u.port !== "443") return "Use the normal HTTPS port.";
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".") && !host.includes(":")) return "That address points inside a private network.";
  if (isPrivateIp(host)) return "That address points inside a private network.";
  if (raw.length > 500) return "That address is too long.";
  return null;
}

/** Signature header: t=<unix seconds>,v1=<HMAC-SHA256 of "t.body" with the endpoint's secret>. */
export function sign(secret: string, body: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
}

/** Minutes to wait before each retry. After the last one the delivery is marked failed. */
export const RETRY_MINUTES = [1, 5, 30, 120, 720, 1440];
export const retryAt = (attempts: number, now = new Date()): Date | null =>
  attempts > RETRY_MINUTES.length ? null : new Date(now.getTime() + RETRY_MINUTES[attempts - 1] * 60_000);
/** Endpoints are switched off after this many failed sends in a row. */
export const DISABLE_AFTER = 20;

/* Government access channel. */
export const GOV_FIELDS = { name: "Full name", admission_no: "Admission number", class: "Class", gender: "Gender", date_of_birth: "Date of birth" } as const;
export type GovField = keyof typeof GOV_FIELDS;
/** Records are released for 7 days after approval; then the request closes. */
export const GOV_RELEASE_DAYS = 7;

export function govRequestProblem(r: { kind: string; schoolId?: string | null; fields: string[]; tellSchool: boolean; gagReason?: string | null; legalBasis: string }): string | null {
  if (r.legalBasis.trim().length < 15) return "Write the law or court order the request relies on.";
  if (r.kind === "records") {
    if (!r.schoolId) return "Choose the school the records are about.";
    if (!r.fields.length) return "Choose at least one field.";
    if (r.fields.some((f) => !(f in GOV_FIELDS))) return "Choose fields from the list.";
  }
  if (r.kind === "statistics" && r.fields.length) return "Counts don't take fields.";
  if (!r.tellSchool && (r.gagReason?.trim().length ?? 0) < 10) return "Not telling the school needs the court order that forbids it.";
  return null;
}

/** A second staff member decides; the person who logged the request can't approve it. */
export function govDecisionProblem(req: { status: string; receivedBy: string }, by: string): string | null {
  if (req.status !== "received") return "That request was already decided.";
  if (req.receivedBy === by) return "Someone other than the person who logged it has to decide.";
  return null;
}
