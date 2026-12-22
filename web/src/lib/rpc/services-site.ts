import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { SiteService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { checkDomain, createPage, deletePage, getDomain, getPage, listPages, publishPage, removeDomain, savePage, setDomain, siteCode } from "../site";
import { HOME } from "../site-rules";

/* The school website builder over the API (C-EDU-086). Same rules as the screens: lib/site.ts. */

type HC = Parameters<typeof callOf>[0];
const base = () => (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");
const json = (s: string | undefined, field: string) => {
  if (s == null || s === "") return undefined;
  try { return JSON.parse(s) as unknown; } catch { throw invalid(`${field} isn't valid JSON`); }
};
const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);

export function siteRoutes(r: ConnectRouter) {
  const page = (code: string, p: Awaited<ReturnType<typeof getPage>>) => ({
    id: p.id, slug: p.slug, title: p.title, blocksJson: JSON.stringify(p.blocks), published: p.published, inMenu: p.inMenu, sort: p.sort, version: p.version,
    updatedAt: timestampFromDate(p.updatedAt), url: `${base()}/sites/${code}${p.slug === HOME ? "" : `/${p.slug}`}`,
  });
  const domain = (d: NonNullable<Awaited<ReturnType<typeof getDomain>>>) => ({
    domain: d.domain, status: d.status, records: d.records, lastResult: d.lastResult ?? "", lastCheckAt: ts(d.lastCheckAt), verifiedAt: ts(d.verifiedAt), connectedAt: ts(d.connectedAt),
  });
  const ctxOf = (hc: HC) => { const { ctx } = callOf(hc); return { ctx, code: siteCode(ctx.school.code) }; };
  r.service(SiteService, {
    async listSitePages(_req, hc) { const { ctx, code } = ctxOf(hc); return { pages: (await listPages(ctx)).map((p) => page(code, p)) }; },
    async getSitePage(req, hc) { const { ctx, code } = ctxOf(hc); return { page: page(code, await getPage(ctx, uuid(req.id, "id", true)!)) }; },
    async createSitePage(req, hc) { const { ctx, code } = ctxOf(hc); return { page: page(code, await createPage(ctx, { slug: req.slug, title: req.title, blocks: json(req.blocksJson, "blocks_json") })) }; },
    async saveSitePage(req, hc) {
      const { ctx, code } = ctxOf(hc);
      const blocks = json(req.blocksJson, "blocks_json");
      if (blocks === undefined) throw invalid("blocks_json is required");
      return { page: page(code, await savePage(ctx, uuid(req.id, "id", true)!, { title: req.title ?? null, slug: req.slug ?? null, blocks, inMenu: req.inMenu ?? null, sort: req.sort ?? null, baseVersion: req.baseVersion })) };
    },
    async publishSitePage(req, hc) { const { ctx, code } = ctxOf(hc); return { page: page(code, await publishPage(ctx, uuid(req.id, "id", true)!, req.published)) }; },
    async deleteSitePage(req, hc) { const { ctx } = ctxOf(hc); await deletePage(ctx, uuid(req.id, "id", true)!); return {}; },
    async getSiteDomain(_req, hc) { const { ctx } = ctxOf(hc); const d = await getDomain(ctx); return { domain: d ? domain(d) : undefined }; },
    async setSiteDomain(req, hc) { const { ctx } = ctxOf(hc); if (!req.domain) throw invalid("domain is required"); return { domain: domain((await setDomain(ctx, req.domain))!) }; },
    async checkSiteDomain(_req, hc) { const { ctx } = ctxOf(hc); return { domain: domain((await checkDomain(ctx))!) }; },
    async removeSiteDomain(_req, hc) { const { ctx } = ctxOf(hc); await removeDomain(ctx); return {}; },
  });
}
