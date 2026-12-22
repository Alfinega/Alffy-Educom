import "server-only";
import { randomBytes } from "node:crypto";
import { promises as dns } from "node:dns";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { screen } from "./content-filter";
import { HOME, PAGES_MAX, blocksText, cleanBlocks, domainRefusal, normaliseDomain, slugRefusal, starterBlocks, verifyRecordName, verifyRecordValue, DNS_TARGET, isApex, dnsVerdict, type Block } from "./site-rules";

/* School website pages builder and custom domains (C-EDU-086). Shared by the screens, the public site and the API. */

export const maySiteEdit = (ctx: Ctx) => ctx.perms.has("settings.manage");
function assertEdit(ctx: Ctx) { if (!maySiteEdit(ctx)) throw new Forbidden("Only school admins edit the website."); }
export const siteCode = (code: string) => code.toLowerCase();

type Page = typeof s.sitePages.$inferSelect;
const view = (p: Page) => ({ id: p.id, slug: p.slug, title: p.title, blocks: p.blocks as Block[], published: p.published, inMenu: p.inMenu, sort: p.sort, version: p.version, updatedAt: p.updatedAt });

export async function listPages(ctx: Ctx) {
  assertEdit(ctx);
  const rows = await db.select().from(s.sitePages).where(eq(s.sitePages.schoolId, ctx.school.id)).orderBy(asc(s.sitePages.sort), asc(s.sitePages.createdAt));
  return rows.map(view);
}

async function pageFor(ctx: Ctx, id: string) {
  assertEdit(ctx);
  const p = await db.query.sitePages.findFirst({ where: and(eq(s.sitePages.id, id), eq(s.sitePages.schoolId, ctx.school.id)) });
  if (!p) throw new UserError("Page not found.");
  return p;
}
export const getPage = async (ctx: Ctx, id: string) => view(await pageFor(ctx, id));

async function screenBlocks(ctx: Ctx, title: string, blocks: Block[]) {
  const sec = ctx.school.settings.security;
  const whole = screen(`${title} ${blocksText(blocks)}`, { strict: sec?.filterStrict, extraWords: sec?.filterExtraWords });
  if (whole.action === "allow" && !whole.flag) return { title, blocks };
  const m = (x: string) => (x.trim() ? moderate(ctx, "website", x) : Promise.resolve(x));
  const out = await Promise.all(blocks.map(async (b): Promise<Block> => {
    if (b.type === "hero") return { ...b, title: await m(b.title), subtitle: await m(b.subtitle), buttonLabel: await m(b.buttonLabel) };
    if (b.type === "text") return { ...b, markdown: await m(b.markdown) };
    if (b.type === "cards") return { ...b, cards: await Promise.all(b.cards.map(async (c) => ({ title: await m(c.title), text: await m(c.text) }))) };
    if (b.type === "button") return { ...b, label: await m(b.label) };
    return b;
  }));
  return { title: await m(title), blocks: out };
}

function titleOk(t: string) {
  const n = t.trim().length;
  if (n < 1) throw new UserError("Give the page a title.");
  if (n > 120) throw new UserError("Keep the title under 120 characters.");
  return t.trim();
}

export async function createPage(ctx: Ctx, v: { slug: string; title: string; blocks?: unknown }) {
  assertEdit(ctx);
  const slug = v.slug.trim().toLowerCase(), bad = slugRefusal(slug);
  if (bad) throw new UserError(bad);
  const title = titleOk(v.title);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.sitePages).where(eq(s.sitePages.schoolId, ctx.school.id));
  if (n >= PAGES_MAX) throw new UserError(`A school website can have up to ${PAGES_MAX} pages.`);
  if (await db.query.sitePages.findFirst({ where: and(eq(s.sitePages.schoolId, ctx.school.id), eq(s.sitePages.slug, slug)) })) throw new UserError("There's already a page at that address.");
  const cleaned = cleanBlocks(v.blocks ?? (slug === HOME ? starterBlocks(ctx.school.name) : [{ type: "text", markdown: `## ${title}\n\n` }]));
  if (!cleaned.ok) throw new UserError(cleaned.error);
  const scr = await screenBlocks(ctx, title, cleaned.blocks);
  const [p] = await db.insert(s.sitePages).values({ schoolId: ctx.school.id, slug, title: scr.title, blocks: scr.blocks, sort: n, updatedBy: ctx.user.id }).returning();
  await audit(ctx, "website.page_create", "site_page", p.id, { slug });
  return view(p);
}

export async function savePage(ctx: Ctx, id: string, v: { title?: string | null; slug?: string | null; blocks: unknown; inMenu?: boolean | null; sort?: number | null; baseVersion: number }) {
  const p = await pageFor(ctx, id);
  if (v.baseVersion !== p.version) throw new UserError("Someone else saved this page since you opened it. Reload to see their changes, then make yours again.");
  const title = v.title != null ? titleOk(v.title) : p.title;
  let slug = p.slug;
  if (v.slug != null && v.slug !== p.slug) {
    slug = v.slug.trim().toLowerCase();
    const bad = slugRefusal(slug); if (bad) throw new UserError(bad);
    if (p.slug === HOME) throw new UserError("The home page keeps its address.");
    if (await db.query.sitePages.findFirst({ where: and(eq(s.sitePages.schoolId, ctx.school.id), eq(s.sitePages.slug, slug)) })) throw new UserError("There's already a page at that address.");
  }
  const cleaned = cleanBlocks(v.blocks);
  if (!cleaned.ok) throw new UserError(cleaned.error);
  const scr = await screenBlocks(ctx, title, cleaned.blocks);
  const [u] = await db.update(s.sitePages).set({
    title: scr.title, slug, blocks: scr.blocks, inMenu: v.inMenu ?? p.inMenu, sort: v.sort == null ? p.sort : Math.max(0, Math.min(999, Math.round(v.sort))),
    version: p.version + 1, updatedAt: new Date(), updatedBy: ctx.user.id,
  }).where(and(eq(s.sitePages.id, id), eq(s.sitePages.version, p.version))).returning();
  if (!u) throw new UserError("Someone else saved this page since you opened it. Reload to see their changes, then make yours again.");
  await audit(ctx, "website.page_save", "site_page", id, { version: u.version });
  return view(u);
}

export async function publishPage(ctx: Ctx, id: string, published: boolean) {
  const p = await pageFor(ctx, id);
  const [u] = await db.update(s.sitePages).set({ published, updatedAt: new Date(), updatedBy: ctx.user.id }).where(eq(s.sitePages.id, p.id)).returning();
  await audit(ctx, published ? "website.publish" : "website.unpublish", "site_page", id, { slug: p.slug });
  return view(u);
}

export async function deletePage(ctx: Ctx, id: string) {
  const p = await pageFor(ctx, id);
  await db.delete(s.sitePages).where(eq(s.sitePages.id, p.id));
  await audit(ctx, "website.page_delete", "site_page", id, { slug: p.slug, title: p.title });
}

/* Public side: only published pages, and only the school's public contact details. */
async function siteOf(school: typeof s.schools.$inferSelect | undefined) {
  if (!school) return null;
  const pages = await db.select().from(s.sitePages).where(and(eq(s.sitePages.schoolId, school.id), eq(s.sitePages.published, true))).orderBy(asc(s.sitePages.sort), asc(s.sitePages.createdAt));
  if (!pages.length) return null;
  return { school: { name: school.name, motto: school.motto, address: school.address, phone: school.phone, email: school.email, code: siteCode(school.code) }, pages: pages.map(view) };
}
export async function publicSiteByCode(code: string) {
  if (!/^[a-z0-9-]{1,40}$/.test(code)) return null;
  return siteOf(await db.query.schools.findFirst({ where: sql`lower(${s.schools.code}) = ${code}` }));
}
export async function publicSiteByDomain(host: string) {
  const domain = normaliseDomain(host.split(":")[0]);
  const d = await db.query.siteDomains.findFirst({ where: and(eq(s.siteDomains.domain, domain), inArray(s.siteDomains.status, ["verified", "connected"])) });
  if (!d) return null;
  return siteOf(await db.query.schools.findFirst({ where: eq(s.schools.id, d.schoolId) }));
}

/* Custom domains. */
type Domain = typeof s.siteDomains.$inferSelect;
const domainView = (d: Domain | undefined | null) => d ? ({
  domain: d.domain, status: d.status as "pending" | "verified" | "connected", lastCheckAt: d.lastCheckAt, lastResult: d.lastResult, verifiedAt: d.verifiedAt, connectedAt: d.connectedAt,
  records: [{ type: "TXT", name: verifyRecordName(d.domain), value: verifyRecordValue(d.token) }, ...pointRecords(d.domain)],
}) : null;
const pointRecords = (domain: string) => (isApex(domain) ? [{ type: "A", name: domain, value: DNS_TARGET.a }] : [{ type: "CNAME", name: domain, value: DNS_TARGET.cname }]);

export async function getDomain(ctx: Ctx) {
  assertEdit(ctx);
  return domainView(await db.query.siteDomains.findFirst({ where: eq(s.siteDomains.schoolId, ctx.school.id) }));
}

export async function setDomain(ctx: Ctx, raw: string) {
  assertEdit(ctx);
  const domain = normaliseDomain(raw), bad = domainRefusal(domain);
  if (bad) throw new UserError(bad);
  const taken = await db.query.siteDomains.findFirst({ where: eq(s.siteDomains.domain, domain) });
  if (taken && taken.schoolId !== ctx.school.id) throw new UserError("That domain is already used by another EDUCOM school.");
  const old = await db.query.siteDomains.findFirst({ where: eq(s.siteDomains.schoolId, ctx.school.id) });
  if (old?.domain === domain) return domainView(old);
  if (old) { await disconnect(old.domain); await db.delete(s.siteDomains).where(eq(s.siteDomains.id, old.id)); }
  const [d] = await db.insert(s.siteDomains).values({ schoolId: ctx.school.id, domain, token: randomBytes(12).toString("hex") }).returning();
  await audit(ctx, "website.domain_set", "site_domain", d.id, { domain, replaced: old?.domain ?? null });
  return domainView(d);
}

export async function removeDomain(ctx: Ctx) {
  assertEdit(ctx);
  const d = await db.query.siteDomains.findFirst({ where: eq(s.siteDomains.schoolId, ctx.school.id) });
  if (!d) throw new UserError("No domain is set.");
  await disconnect(d.domain);
  await db.delete(s.siteDomains).where(eq(s.siteDomains.id, d.id));
  await audit(ctx, "website.domain_remove", "site_domain", d.id, { domain: d.domain });
}

async function lookupTxt(name: string): Promise<string[][]> {
  try { return await dns.resolveTxt(name); } catch { return []; }
}

/** Attaches the domain to EDUCOM's host when EDUCOM has a hosting key set (VERCEL_API_TOKEN and VERCEL_PROJECT_ID); otherwise EDUCOM staff add it. */
async function connect(domain: string): Promise<{ ok: boolean; result: string } | null> {
  const token = process.env.VERCEL_API_TOKEN, project = process.env.VERCEL_PROJECT_ID, team = process.env.VERCEL_TEAM_ID;
  if (!token || !project) return null;
  try {
    const r = await fetch(`https://api.vercel.com/v10/projects/${encodeURIComponent(project)}/domains${team ? `?teamId=${encodeURIComponent(team)}` : ""}`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ name: domain }), signal: AbortSignal.timeout(10_000),
    });
    if (r.ok) return { ok: true, result: "Connected to EDUCOM's host." };
    const j = (await r.json().catch(() => ({}))) as { error?: { code?: string } };
    if (j.error?.code === "domain_already_in_use" || j.error?.code === "domain_already_exists") return { ok: true, result: "Already connected to EDUCOM's host." };
    return { ok: false, result: "EDUCOM's host didn't accept the domain yet. EDUCOM staff have been shown it to finish." };
  } catch { return { ok: false, result: "EDUCOM's host couldn't be reached. Try again later." }; }
}
async function disconnect(domain: string) {
  const token = process.env.VERCEL_API_TOKEN, project = process.env.VERCEL_PROJECT_ID, team = process.env.VERCEL_TEAM_ID;
  if (!token || !project) return;
  await fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(project)}/domains/${encodeURIComponent(domain)}${team ? `?teamId=${encodeURIComponent(team)}` : ""}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
}

export async function checkDomain(ctx: Ctx) {
  assertEdit(ctx);
  const d = await db.query.siteDomains.findFirst({ where: eq(s.siteDomains.schoolId, ctx.school.id) });
  if (!d) throw new UserError("Add a domain first.");
  const v = dnsVerdict(await lookupTxt(verifyRecordName(d.domain)), d.token);
  let status = d.status, result = v.result, verifiedAt = d.verifiedAt, connectedAt = d.connectedAt;
  if (v.ok) {
    verifiedAt ??= new Date();
    if (status === "pending") status = "verified";
    if (status !== "connected") {
      const c = await connect(d.domain);
      if (c?.ok) { status = "connected"; connectedAt = new Date(); }
      result = c ? `${v.result} ${c.result}` : `${v.result} EDUCOM staff will connect it to EDUCOM's host.`;
    }
  } else if (status !== "pending") {
    result = `${v.result} The site keeps working while EDUCOM checks again.`;
  }
  const [u] = await db.update(s.siteDomains).set({ status, lastCheckAt: new Date(), lastResult: result, verifiedAt, connectedAt }).where(eq(s.siteDomains.id, d.id)).returning();
  await audit(ctx, "website.domain_check", "site_domain", d.id, { domain: d.domain, status });
  return domainView(u);
}

/** EDUCOM staff: domains schools have proved they own, waiting to be added to EDUCOM's host. */
export async function domainsToConnect() {
  return db.select({ id: s.siteDomains.id, domain: s.siteDomains.domain, status: s.siteDomains.status, verifiedAt: s.siteDomains.verifiedAt, school: s.schools.name })
    .from(s.siteDomains).innerJoin(s.schools, eq(s.schools.id, s.siteDomains.schoolId)).where(inArray(s.siteDomains.status, ["verified", "connected"])).orderBy(asc(s.siteDomains.verifiedAt));
}
export async function markConnected(ctx: Ctx, id: string, connected: boolean) {
  if (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin") throw new Forbidden("EDUCOM staff only.");
  const [u] = await db.update(s.siteDomains).set({ status: connected ? "connected" : "verified", connectedAt: connected ? new Date() : null }).where(and(eq(s.siteDomains.id, id), inArray(s.siteDomains.status, ["verified", "connected"]))).returning();
  if (!u) throw new UserError("That domain isn't verified.");
  await audit(ctx, connected ? "website.domain_connected" : "website.domain_unconnected", "site_domain", id, { domain: u.domain });
}
