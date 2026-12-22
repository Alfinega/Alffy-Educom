import "server-only";
/* Outgoing webhooks (C-EDU-057): EDUCOM tells a school's HTTPS endpoints when something happens. Payloads carry ids, not
   personal details; the receiver reads details through the API with its own scopes. Each send is signed, never follows
   redirects, and never reaches a private network: the name is looked up and checked on every connection. */
import { randomBytes } from "node:crypto";
import { lookup } from "node:dns";
import { after } from "next/server";
import { and, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { Agent, fetch as guardedFetch } from "undici";
import { db, schema as s } from "@/db";
import { notify } from "@/lib/notifications";
import { sealFor, unsealFor } from "@/lib/totp";
import { DISABLE_AFTER, WEBHOOK_EVENTS, isPrivateIp, retryAt, sign, type WebhookEvent } from "@/lib/integrations-rules";

const PURPOSE = "webhook_secret";
export const newSecret = () => `whsec_${randomBytes(24).toString("base64url")}`;
export const sealSecret = (v: string) => sealFor(PURPOSE, v);
export const openSecret = (v: string) => unsealFor(PURPOSE, v);

/** Connections only to public addresses, checked after the name is looked up, so a name can't be pointed inside a network. */
const guarded = new Agent({
  connect: {
    timeout: 5000,
    lookup(hostname, options, cb) {
      lookup(hostname, { ...options, all: true }, (err, addrs) => {
        if (err) return cb(err, "", 4);
        const list = (Array.isArray(addrs) ? addrs : [{ address: addrs as unknown as string, family: 4 }]) as { address: string; family: number }[];
        const bad = list.find((a) => isPrivateIp(a.address));
        if (!list.length || bad) return cb(Object.assign(new Error(`Refused: ${hostname} points inside a private network`), { code: "EPRIVATE" }), "", 4);
        // undici asks for all addresses when options.all is set.
        if ((options as { all?: boolean }).all) return (cb as unknown as (e: null, a: typeof list) => void)(null, list);
        cb(null, list[0].address, list[0].family);
      });
    },
  },
});

/** Tells every endpoint that wants this event. Never throws: a webhook problem must not stop the school's own work. */
export async function emit(schoolId: string, event: WebhookEvent, data: Record<string, unknown>) {
  try {
    const eps = await db.select({ ep: s.webhookEndpoints, pStatus: s.providers.status }).from(s.webhookEndpoints).leftJoin(s.providers, eq(s.providers.id, s.webhookEndpoints.providerId))
      .where(and(eq(s.webhookEndpoints.schoolId, schoolId), eq(s.webhookEndpoints.enabled, true), sql`${event} = any(${s.webhookEndpoints.events})`));
    if (!eps.length) return 0;
    // A provider's endpoint only gets events its school link still allows.
    const providerIds = eps.map((e) => e.ep.providerId).filter((x): x is string => !!x);
    const links = providerIds.length ? await db.select().from(s.providerLinks).where(and(eq(s.providerLinks.schoolId, schoolId), inArray(s.providerLinks.providerId, providerIds), isNull(s.providerLinks.revokedAt))) : [];
    const need = WEBHOOK_EVENTS[event].scope;
    const ok = eps.filter((e) => !e.ep.providerId || (e.pStatus === "approved" && links.some((l) => l.providerId === e.ep.providerId && l.scopes.includes(need))));
    if (!ok.length) return 0;
    const at = new Date().toISOString();
    const rows = await db.insert(s.webhookDeliveries).values(ok.map((e) => ({ endpointId: e.ep.id, schoolId, event, payload: { type: event, schoolId, createdAt: at, data } }))).returning({ id: s.webhookDeliveries.id });
    try { after(() => runDue({ schoolId, limit: 20 })); } catch { /* outside a request: the daily job sends them */ }
    return rows.length;
  } catch (e) {
    console.error("webhook emit failed", e);
    return 0;
  }
}

/** One attempt at one delivery. */
export async function attempt(deliveryId: string) {
  const [row] = await db.select({ d: s.webhookDeliveries, ep: s.webhookEndpoints }).from(s.webhookDeliveries).innerJoin(s.webhookEndpoints, eq(s.webhookEndpoints.id, s.webhookDeliveries.endpointId)).where(eq(s.webhookDeliveries.id, deliveryId));
  if (!row || row.d.status !== "pending") return null;
  const { d, ep } = row;
  const body = JSON.stringify({ id: d.id, ...d.payload });
  let status: number | null = null, error: string | null = null;
  // A switched-off endpoint's messages wait; they're sent if the school switches it back on within the retry window.
  if (!ep.enabled) return null;
  {
    try {
      const res = await guardedFetch(ep.url, {
        method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(8000),
        headers: { "content-type": "application/json", "user-agent": "EDUCOM-Webhooks/1", "educom-event": d.event, "educom-delivery": d.id, "educom-signature": sign(openSecret(ep.secret), body) },
        dispatcher: guarded,
      });
      status = res.status;
      await res.body?.cancel().catch(() => {});
      if (status < 200 || status >= 300) error = status >= 300 && status < 400 ? `Redirected (${status}); webhooks don't follow redirects` : `Answered ${status}`;
    } catch (e) {
      const c = e as { cause?: { code?: string; message?: string }; message?: string; name?: string };
      error = c.cause?.code === "EPRIVATE" ? "Refused: the address points inside a private network" : c.name === "TimeoutError" ? "No answer within 8 seconds" : (c.cause?.message ?? c.message ?? "Couldn't connect").slice(0, 200);
    }
  }
  const attempts = d.attempts + 1;
  if (!error) {
    await db.update(s.webhookDeliveries).set({ status: "delivered", attempts, lastStatus: status, lastError: null, deliveredAt: new Date() }).where(eq(s.webhookDeliveries.id, d.id));
    if (ep.failures) await db.update(s.webhookEndpoints).set({ failures: 0 }).where(eq(s.webhookEndpoints.id, ep.id));
    return "delivered" as const;
  }
  const next = retryAt(attempts);
  await db.update(s.webhookDeliveries).set({ status: next ? "pending" : "failed", attempts, lastStatus: status, lastError: error, nextAttemptAt: next ?? d.nextAttemptAt }).where(eq(s.webhookDeliveries.id, d.id));
  const [e2] = await db.update(s.webhookEndpoints).set({ failures: sql`${s.webhookEndpoints.failures} + 1` }).where(eq(s.webhookEndpoints.id, ep.id)).returning();
  if (e2.enabled && e2.failures >= DISABLE_AFTER) {
    await db.update(s.webhookEndpoints).set({ enabled: false, disabledReason: `Switched off after ${DISABLE_AFTER} failed sends in a row. Last: ${error}` }).where(eq(s.webhookEndpoints.id, ep.id));
    const admins = await db.select({ id: s.memberships.userId }).from(s.memberships).where(and(eq(s.memberships.schoolId, ep.schoolId), eq(s.memberships.role, "institution_admin")));
    for (const a of admins) await notify(a.id, { kind: "school", title: "A webhook was switched off", body: `${new URL(ep.url).host} failed ${DISABLE_AFTER} times in a row. Fix it and switch it back on under Integrations.`, href: "/integrations" });
  }
  return next ? ("retry" as const) : ("failed" as const);
}

/** Sends deliveries that are due, oldest first. */
export async function runDue(opts: { schoolId?: string; limit?: number } = {}) {
  const due = await db.select({ id: s.webhookDeliveries.id }).from(s.webhookDeliveries).innerJoin(s.webhookEndpoints, eq(s.webhookEndpoints.id, s.webhookDeliveries.endpointId))
    .where(and(eq(s.webhookDeliveries.status, "pending"), eq(s.webhookEndpoints.enabled, true), lte(s.webhookDeliveries.nextAttemptAt, new Date()), opts.schoolId ? eq(s.webhookDeliveries.schoolId, opts.schoolId) : undefined))
    .orderBy(s.webhookDeliveries.nextAttemptAt).limit(opts.limit ?? 200);
  const out = { delivered: 0, retry: 0, failed: 0 };
  for (const d of due) { const r = await attempt(d.id); if (r) out[r]++; }
  return out;
}
