import type { Metadata } from "next";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { API_SCOPES, type ApiScope } from "@/lib/api-scopes";
import { GOV_FIELDS, WEBHOOK_EVENTS, EVENT_IDS, type GovField, type WebhookEvent } from "@/lib/integrations-rules";
import { ActionForm, Submit } from "@/components/action-form";
import { addHook, connect, disconnect, hookAction } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Integrations") };
}
const when = (d: Date | null, loc = "en-GB") => d?.toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) ?? "";

/** Approved outside services the school connects, webhooks, and government requests about the school (C-EDU-057). */
export default async function Integrations() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("settings.manage");
  const [providers, links, hooks, govs] = await Promise.all([
    db.select().from(s.providers).orderBy(s.providers.name),
    db.select().from(s.providerLinks).where(and(eq(s.providerLinks.schoolId, ctx.school.id), isNull(s.providerLinks.revokedAt))),
    db.select().from(s.webhookEndpoints).where(eq(s.webhookEndpoints.schoolId, ctx.school.id)).orderBy(s.webhookEndpoints.createdAt),
    db.select().from(s.governmentRequests).where(and(eq(s.governmentRequests.schoolId, ctx.school.id), eq(s.governmentRequests.tellSchool, true), inArray(s.governmentRequests.status, ["approved", "released"]))).orderBy(desc(s.governmentRequests.decidedAt)),
  ]);
  const deliveries = hooks.length ? await db.select().from(s.webhookDeliveries).where(inArray(s.webhookDeliveries.endpointId, hooks.map((h) => h.id))).orderBy(desc(s.webhookDeliveries.createdAt)).limit(30) : [];
  const pname = new Map(providers.map((p) => [p.id, p.name]));
  const linked = new Map(links.map((l) => [l.providerId, l]));
  const approved = providers.filter((p) => p.status === "approved");
  const hostOf = new Map(hooks.map((h) => [h.id, new URL(h.url).host]));

  return (
    <div className="space-y-8">
      <div><h1 className="h1">{t("Integrations")}</h1><p className="muted">{t("Connect outside services that EDUCOM has checked and approved, tell your own systems when things happen, and see any government request about your school.")}</p></div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Approved services")}</h2>
        <p className="muted text-sm">{t("Each service gets only the access you tick, through its own key. If EDUCOM suspends a service, its access to your school stops at once.")}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {providers.filter((p) => p.status === "approved" || linked.has(p.id)).map((p) => {
            const l = linked.get(p.id);
            return (
              <div key={p.id} className="card space-y-2 text-sm" data-testid="provider">
                <div className="flex justify-between gap-2"><b>{p.name}</b>{p.status !== "approved" ? <span className="badge">{t("Suspended by EDUCOM")}</span> : l ? <span className="badge">{t("Connected")}</span> : null}</div>
                <p className="muted">{p.description}</p>
                <p className="text-xs"><a className="text-brand-700 underline" href={p.website} rel="noopener noreferrer" target="_blank">{new URL(p.website).host}</a> · {p.contactEmail}</p>
                {l ? (<>
                  <p className="text-xs">{t("Access:")}{" "}{l.scopes.map((x) => t(API_SCOPES[x as ApiScope]?.label ?? x)).join("; ")}{" "}{t("· since")}{" "}{when(l.createdAt, loc)}</p>
                  <ActionForm action={disconnect}><input type="hidden" name="linkId" value={l.id} /><Submit className="btn-secondary btn-sm">{t("Disconnect")}</Submit></ActionForm>
                </>) : p.status === "approved" && (
                  <ActionForm action={connect} className="space-y-1"><input type="hidden" name="providerId" value={p.id} />
                    {p.scopes.map((x) => <label key={x} className="flex items-center gap-2 text-xs"><input type="checkbox" name="scopes" value={x} />{t(API_SCOPES[x as ApiScope]?.label ?? x)}</label>)}
                    <Submit className="btn btn-sm">{t("Connect")}</Submit></ActionForm>
                )}
              </div>
            );
          })}
          {!approved.length && !links.length && <p className="muted">{t("EDUCOM hasn't approved any services yet.")}</p>}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Webhooks")}</h2>
        <p className="muted text-sm">{t("EDUCOM sends a signed message to your HTTPS address when something happens. Messages carry record numbers, not personal details; your system reads the details through the API. Failed sends are tried again for a day.")}</p>
        {hooks.map((h) => (
          <div key={h.id} className="card space-y-2 text-sm" data-testid="webhook">
            <div className="flex flex-wrap justify-between gap-2"><span className="break-all font-mono text-xs">{h.url}</span><span className="badge">{h.enabled ? "On" : t("Off")}</span></div>
            <p className="text-xs">{h.events.map((e) => t(WEBHOOK_EVENTS[e as WebhookEvent]?.label ?? e)).join(" · ")}{h.providerId ? fill(t(" · for %s"), pname.get(h.providerId) ?? "a provider") : ""}</p>
            {h.disabledReason && !h.enabled && <p className="text-xs text-amber-800">{t(h.disabledReason)}</p>}
            <div className="flex flex-wrap gap-2">
              <ActionForm action={hookAction}><input type="hidden" name="id" value={h.id} /><Submit name="op" value="test" className="btn-secondary btn-sm">{t("Send a test")}</Submit></ActionForm>
              <ActionForm action={hookAction}><input type="hidden" name="id" value={h.id} /><Submit name="op" value={h.enabled ? "off" : "on"} className="btn-secondary btn-sm">{h.enabled ? t("Switch off") : t("Switch on")}</Submit></ActionForm>
              <ActionForm action={hookAction} className="flex items-center gap-1"><input type="hidden" name="id" value={h.id} /><label className="text-xs"><input type="checkbox" name="sure" value="1" /> sure</label><Submit name="op" value="delete" className="btn-secondary btn-sm">{t("Delete")}</Submit></ActionForm>
            </div>
          </div>
        ))}
        <ActionForm action={addHook} resetOnSuccess className="card space-y-2 text-sm">
          <h3 className="font-semibold">{t("Add a webhook")}</h3>
          <label className="label" htmlFor="url">{t("HTTPS address")}</label><input id="url" name="url" className="input" placeholder="https://" required />
          <div className="flex flex-wrap gap-3">{EVENT_IDS.map((e) => <label key={e} className="flex items-center gap-1 text-xs"><input type="checkbox" name="events" value={e} />{t(WEBHOOK_EVENTS[e].label)}</label>)}</div>
          {links.length > 0 && <div><label className="label" htmlFor="providerId">{t("For a connected service (optional)")}</label>
            <select id="providerId" name="providerId" className="input"><option value="">{t("Our own system")}</option>{links.map((l) => <option key={l.id} value={l.providerId}>{pname.get(l.providerId)}</option>)}</select></div>}
          <Submit>{t("Add webhook")}</Submit>
        </ActionForm>
        {deliveries.length > 0 && (
          <div className="card overflow-x-auto p-0"><table className="table text-xs"><thead><tr><th>{t("When")}</th><th>{t("To")}</th><th>{t("Event")}</th><th>{t("Result")}</th></tr></thead>
            <tbody>{deliveries.map((d) => <tr key={d.id}><td>{when(d.createdAt, loc)}</td><td>{hostOf.get(d.endpointId)}</td><td>{d.event}</td>
              <td>{d.status === "delivered" ? fill(t("Delivered (%s)"), d.lastStatus) : d.status === "failed" ? fill(t("Failed: %s"), d.lastError) : d.attempts ? fill(t("Retrying: %s"), d.lastError) : t("Waiting")}</td></tr>)}</tbody></table></div>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("Government requests about your school")}</h2>
        <p className="muted text-sm">{t("When a government body is given records about your students, EDUCOM shows it here, unless a court order forbids telling you.")}</p>
        {govs.map((g) => <div key={g.id} className="card text-sm" data-testid="gov">{g.agency}{" "}{t("· ref.")}{" "}{g.reference} · {when(g.decidedAt, loc)}<br /><span className="text-xs">{t("Under")}{" "}{g.legalBasis}{t(". Fields:")}{" "}{g.fields.map((f) => t(GOV_FIELDS[f as GovField] ?? f)).join(", ")}{g.releasedAt ? fill(t(" · handed over %s"), when(g.releasedAt, loc)) : ""}</span></div>)}
        {!govs.length && <p className="muted">{t("None.")}</p>}
      </section>
    </div>
  );
}
