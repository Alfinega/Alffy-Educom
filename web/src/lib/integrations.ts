import "server-only";
/* Approved providers, school opt-in, webhook endpoints and the government access channel (C-EDU-057). */
import { and, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "@/lib/audit";
import { Forbidden, type Ctx } from "@/lib/auth";
import { auth } from "@/lib/better-auth";
import { API_SCOPES, toPermissions, type ApiScope } from "@/lib/api-scopes";
import { UserError } from "@/lib/errors";
import { toCsv } from "@/lib/csv";
import { notify } from "@/lib/notifications";
import { EVENT_IDS, GOV_FIELDS, GOV_RELEASE_DAYS, eventsFor, govDecisionProblem, govRequestProblem, urlProblem, type GovField } from "@/lib/integrations-rules";
import { attempt, newSecret, sealSecret } from "@/lib/webhooks";

type Staff = { user: { id: string; systemRole: string | null }; school: { id: string } | null };
const admins = async (schoolId: string) => (await db.select({ id: s.memberships.userId }).from(s.memberships).where(and(eq(s.memberships.schoolId, schoolId), eq(s.memberships.role, "institution_admin")))).map((m) => m.id);

/* ---------- Provider registry (EDUCOM staff) ---------- */

export async function addProvider(actor: Staff, v: { name: string; website: string; contactEmail: string; description: string; scopes: ApiScope[] }) {
  if (!v.website.startsWith("https://")) throw new UserError("The website must start with https://");
  const [p] = await db.insert(s.providers).values({ ...v, approvedBy: actor.user.id }).returning();
  await audit(actor, "provider.approve", "provider", p.id, { name: v.name, scopes: v.scopes });
  return p;
}

/** Suspending a provider cuts off every school's key and webhooks at once; schools are told. */
export async function setProviderStatus(actor: Staff, id: string, status: "approved" | "suspended", reason: string | null) {
  const [p] = await db.update(s.providers).set({ status, statusReason: reason, updatedAt: new Date() }).where(eq(s.providers.id, id)).returning();
  if (!p) throw new UserError("Provider not found.");
  await audit(actor, status === "suspended" ? "provider.suspend" : "provider.reinstate", "provider", id, { reason });
  const links = await db.select({ schoolId: s.providerLinks.schoolId }).from(s.providerLinks).where(and(eq(s.providerLinks.providerId, id), isNull(s.providerLinks.revokedAt)));
  for (const l of links) for (const a of await admins(l.schoolId)) {
    await notify(a, status === "suspended"
      ? { kind: "security", title: `EDUCOM suspended ${p.name}`, body: `${reason ?? ""} Its access to your school is stopped until EDUCOM reinstates it.`.trim(), href: "/integrations" }
      : { kind: "school", title: `${p.name} is approved again`, body: "Its access to your school works again.", href: "/integrations" });
  }
  return p;
}

/* ---------- School opt-in ---------- */

export async function connectProvider(ctx: Ctx, providerId: string, scopes: ApiScope[]) {
  const p = await db.query.providers.findFirst({ where: eq(s.providers.id, providerId) });
  if (!p || p.status !== "approved") throw new UserError("Only providers EDUCOM has approved can be connected.");
  if (!scopes.length) throw new UserError("Choose at least one kind of access.");
  const outside = scopes.filter((x) => !p.scopes.includes(x));
  if (outside.length) throw new UserError(`${p.name} isn't approved for: ${outside.join(", ")}`);
  const missing = scopes.filter((sc) => API_SCOPES[sc].perms.length && !API_SCOPES[sc].perms.some((x) => ctx.perms.has(x)));
  if (missing.length) throw new UserError(`You can't give access you don't have yourself: ${missing.join(", ")}`);
  const live = await db.query.providerLinks.findFirst({ where: and(eq(s.providerLinks.schoolId, ctx.school.id), eq(s.providerLinks.providerId, p.id), isNull(s.providerLinks.revokedAt)) });
  if (live) throw new UserError(`${p.name} is already connected. Disconnect it first to change its access.`);
  const key = await auth.api.createApiKey({ body: { name: `${p.name} (approved provider)`, userId: ctx.user.id, permissions: toPermissions(scopes), metadata: { schoolId: ctx.school.id, providerId: p.id }, expiresIn: null } });
  const [link] = await db.insert(s.providerLinks).values({ schoolId: ctx.school.id, providerId: p.id, scopes, apiKeyId: key.id, connectedBy: ctx.user.id }).returning();
  await audit(ctx, "provider.connect", "provider", p.id, { scopes, link: link.id });
  return { link, key: key.key, provider: p };
}

export async function disconnectProvider(ctx: Ctx, linkId: string) {
  const [link] = await db.update(s.providerLinks).set({ revokedAt: new Date(), revokedBy: ctx.user.id })
    .where(and(eq(s.providerLinks.id, linkId), eq(s.providerLinks.schoolId, ctx.school.id), isNull(s.providerLinks.revokedAt))).returning();
  if (!link) throw new UserError("That connection was already removed.");
  await db.update(s.apiKeys).set({ enabled: false, updatedAt: new Date() }).where(eq(s.apiKeys.id, link.apiKeyId));
  await db.update(s.webhookEndpoints).set({ enabled: false, disabledReason: "Provider disconnected" }).where(and(eq(s.webhookEndpoints.schoolId, ctx.school.id), eq(s.webhookEndpoints.providerId, link.providerId)));
  await audit(ctx, "provider.disconnect", "provider", link.providerId, { link: link.id });
  return link;
}

/* ---------- Webhook endpoints ---------- */

export async function addEndpoint(ctx: Ctx, v: { url: string; events: string[]; providerId: string | null }) {
  const problem = urlProblem(v.url);
  if (problem) throw new UserError(problem);
  const events = [...new Set(v.events)].filter((e) => (EVENT_IDS as string[]).includes(e));
  if (!events.length) throw new UserError("Choose at least one event.");
  if (v.providerId) {
    const link = await db.query.providerLinks.findFirst({ where: and(eq(s.providerLinks.schoolId, ctx.school.id), eq(s.providerLinks.providerId, v.providerId), isNull(s.providerLinks.revokedAt)) });
    if (!link) throw new UserError("Connect the provider first.");
    const allowed = eventsFor(link.scopes) as string[];
    const extra = events.filter((e) => !allowed.includes(e));
    if (extra.length) throw new UserError(`The access you gave this provider doesn't cover: ${extra.join(", ")}`);
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.webhookEndpoints).where(eq(s.webhookEndpoints.schoolId, ctx.school.id));
  if (n >= 10) throw new UserError("A school can have up to 10 webhook addresses.");
  const secret = newSecret();
  const [ep] = await db.insert(s.webhookEndpoints).values({ schoolId: ctx.school.id, providerId: v.providerId, url: new URL(v.url.trim()).toString(), events, secret: sealSecret(secret), createdBy: ctx.user.id }).returning();
  await audit(ctx, "webhook.add", "webhook", ep.id, { host: new URL(ep.url).host, events });
  return { ep, secret };
}

async function myEndpoint(ctx: Ctx, id: string) {
  const ep = await db.query.webhookEndpoints.findFirst({ where: and(eq(s.webhookEndpoints.id, id), eq(s.webhookEndpoints.schoolId, ctx.school.id)) });
  if (!ep) throw new UserError("Webhook not found.");
  return ep;
}

export async function setEndpointEnabled(ctx: Ctx, id: string, enabled: boolean) {
  const ep = await myEndpoint(ctx, id);
  if (enabled && ep.providerId) {
    const ok = await db.select({ st: s.providers.status }).from(s.providerLinks).innerJoin(s.providers, eq(s.providers.id, s.providerLinks.providerId))
      .where(and(eq(s.providerLinks.schoolId, ctx.school.id), eq(s.providerLinks.providerId, ep.providerId), isNull(s.providerLinks.revokedAt)));
    if (!ok.length || ok[0].st !== "approved") throw new UserError("The provider isn't connected and approved, so this can't be switched on.");
  }
  await db.update(s.webhookEndpoints).set({ enabled, failures: 0, disabledReason: enabled ? null : "Switched off by the school" }).where(eq(s.webhookEndpoints.id, ep.id));
  if (enabled) await db.update(s.webhookDeliveries).set({ status: "pending", attempts: 0, nextAttemptAt: new Date() }).where(and(eq(s.webhookDeliveries.endpointId, ep.id), eq(s.webhookDeliveries.status, "failed"), ne(s.webhookDeliveries.event, "test"), gt(s.webhookDeliveries.createdAt, new Date(Date.now() - 86400_000))));
  await audit(ctx, enabled ? "webhook.enable" : "webhook.disable", "webhook", ep.id, {});
}

export async function deleteEndpoint(ctx: Ctx, id: string) {
  const ep = await myEndpoint(ctx, id);
  await db.delete(s.webhookEndpoints).where(eq(s.webhookEndpoints.id, ep.id));
  await audit(ctx, "webhook.delete", "webhook", ep.id, { host: new URL(ep.url).host });
}

/** Sends a signed test event at once and says how it went. */
export async function testEndpoint(ctx: Ctx, id: string) {
  const ep = await myEndpoint(ctx, id);
  const [d] = await db.insert(s.webhookDeliveries).values({ endpointId: ep.id, schoolId: ctx.school.id, event: "test", payload: { type: "test", schoolId: ctx.school.id, createdAt: new Date().toISOString(), data: {} } }).returning();
  const r = await attempt(d.id);
  // A test is sent once; it isn't retried.
  if (r !== "delivered") await db.update(s.webhookDeliveries).set({ status: "failed" }).where(eq(s.webhookDeliveries.id, d.id));
  const done = await db.query.webhookDeliveries.findFirst({ where: eq(s.webhookDeliveries.id, d.id) });
  return { ok: r === "delivered", detail: done?.lastError ?? `Answered ${done?.lastStatus}` };
}

/* ---------- Government access channel (EDUCOM staff) ---------- */

export type GovInput = { agency: string; officer: string; officerEmail: string; reference: string; legalBasis: string; kind: "statistics" | "records"; schoolId: string | null; fields: GovField[]; tellSchool: boolean; gagReason: string | null };

export async function logGovRequest(actor: Staff, v: GovInput) {
  const problem = govRequestProblem(v);
  if (problem) throw new UserError(problem);
  const [r] = await db.insert(s.governmentRequests).values({ ...v, schoolId: v.kind === "records" ? v.schoolId : null, gagReason: v.tellSchool ? null : v.gagReason, receivedBy: actor.user.id }).returning();
  await audit(actor, "gov.request", "government_request", r.id, { agency: v.agency, kind: v.kind, schoolId: r.schoolId, fields: v.fields, tellSchool: v.tellSchool });
  return r;
}

/** A second staff member approves or refuses. Records about named students need a System Master. */
export async function decideGovRequest(actor: Staff, id: string, approve: boolean, note: string) {
  const r = await db.query.governmentRequests.findFirst({ where: eq(s.governmentRequests.id, id) });
  if (!r) throw new UserError("Request not found.");
  const problem = govDecisionProblem(r, actor.user.id);
  if (problem) throw new UserError(problem);
  if (approve && r.kind === "records" && actor.user.systemRole !== "system_master") throw new Forbidden("Only a System Master can release records about named students.");
  const [u] = await db.update(s.governmentRequests).set({ status: approve ? "approved" : "refused", decidedBy: actor.user.id, decidedAt: new Date(), decisionNote: note })
    .where(and(eq(s.governmentRequests.id, id), eq(s.governmentRequests.status, "received"))).returning();
  if (!u) throw new UserError("That request was already decided.");
  await audit(actor, approve ? "gov.approve" : "gov.refuse", "government_request", id, { note });
  if (approve && u.schoolId && u.tellSchool) {
    for (const a of await admins(u.schoolId)) await notify(a, { kind: "security", title: `${u.agency} was given student records`, body: `Under ${u.legalBasis} (ref. ${u.reference}): ${u.fields.map((f) => GOV_FIELDS[f as GovField] ?? f).join(", ")}. See Integrations for the record.`, href: "/integrations" });
  }
  return u;
}

export const releaseOpen = (r: { status: string; decidedAt: Date | null }, now = new Date()) =>
  (r.status === "approved" || r.status === "released") && !!r.decidedAt && now.getTime() - r.decidedAt.getTime() < GOV_RELEASE_DAYS * 86400_000;

const csv = (rows: (string | number)[][]) => toCsv(rows);

/** The file a government body receives. Counts under 5 are shown as "<5" so no child can be picked out. */
export async function govExport(actor: Staff, id: string) {
  const r = await db.query.governmentRequests.findFirst({ where: eq(s.governmentRequests.id, id) });
  if (!r || !releaseOpen(r)) throw new UserError("This request isn't approved, or its 7 days have passed.");
  let body: string;
  if (r.kind === "statistics") {
    const rows = await db.select({ code: s.schools.code, school: s.schools.name, country: s.schools.country, level: s.levels.name, gender: s.students.gender, n: sql<number>`count(*)::int` })
      .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId)).innerJoin(s.streams, eq(s.streams.id, s.enrolments.streamId)).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).innerJoin(s.schools, eq(s.schools.id, s.students.schoolId))
      .where(and(eq(s.enrolments.status, "active"), isNull(s.students.deletedAt)))
      .groupBy(s.schools.code, s.schools.name, s.schools.country, s.levels.name, s.levels.sortOrder, s.students.gender).orderBy(s.schools.name, s.levels.sortOrder);
    body = csv([["school_code", "school", "country", "class_level", "gender", "students"], ...rows.map((x) => [x.code, x.school, x.country, x.level, x.gender, x.n < 5 ? "<5" : x.n])]);
  } else {
    const f = r.fields as GovField[];
    const rows = await db.select({ first: s.students.firstName, last: s.students.lastName, adm: s.students.admissionNo, gender: s.students.gender, dob: s.students.dateOfBirth, level: s.levels.name, stream: s.streams.name })
      .from(s.students).leftJoin(s.enrolments, and(eq(s.enrolments.studentId, s.students.id), eq(s.enrolments.status, "active"))).leftJoin(s.streams, eq(s.streams.id, s.enrolments.streamId)).leftJoin(s.levels, eq(s.levels.id, s.streams.levelId))
      .where(and(eq(s.students.schoolId, r.schoolId!), isNull(s.students.deletedAt), inArray(s.students.status, ["active"]))).orderBy(s.students.lastName, s.students.firstName);
    const pick: Record<GovField, (x: (typeof rows)[number]) => string> = { name: (x) => `${x.first} ${x.last}`, admission_no: (x) => x.adm, class: (x) => (x.level ? `${x.level} ${x.stream}` : ""), gender: (x) => x.gender, date_of_birth: (x) => x.dob };
    body = csv([f, ...rows.map((x) => f.map((k) => pick[k](x)))]);
  }
  await db.update(s.governmentRequests).set({ status: "released", releasedAt: r.releasedAt ?? new Date(), releasedBy: r.releasedBy ?? actor.user.id }).where(eq(s.governmentRequests.id, id));
  await audit(actor, "gov.release", "government_request", id, { kind: r.kind, bytes: body.length });
  return { body, filename: `educom-${r.kind}-${r.reference.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40)}.csv` };
}
