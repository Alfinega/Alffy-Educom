import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { UsageService } from "@educom/brain/api";
import { callOf, invalid } from "./auth";
import { usageOf } from "../usage";
import { setupProgress } from "../setup-progress";
import { articlesFor, searchHelp } from "../help-articles";

/** Usage analytics, the setup checklist and the help centre on the developer API (C-EDU-070, D-EDU-104). */
export function usageRoutes(r: ConnectRouter) {
  r.service(UsageService, {
    async getUsage(req, hc) {
      const { ctx } = callOf(hc);
      if (!ctx.perms.has("analytics.view")) throw invalid("Analytics aren't open to this key's owner.");
      const days = req.days || 30;
      if (days < 1 || days > 90) throw invalid("days must be 1 to 90.");
      const u = await usageOf(ctx.school.id, days);
      return { days, roles: u.roles.map((x) => ({ role: x.role, people: x.people, active7Days: x.active7, activeInPeriod: x.active30 })), areas: u.areas.map((a) => ({ area: a.area, changes: a.n })), daily: u.daily.map((d) => ({ day: d.day, changes: d.n })) };
    },
    async getSetupChecklist(_req, hc) {
      const { ctx } = callOf(hc);
      if (!ctx.perms.has("settings.manage")) throw invalid("The setup checklist is for the school's administrators.");
      const p = await setupProgress(ctx);
      return { steps: p.steps.map((x) => ({ key: x.key, title: x.title, why: x.why, path: x.href, done: x.done })), done: p.done, total: p.total, hidden: p.hidden };
    },
    async listHelpArticles(req, hc) {
      const { ctx } = callOf(hc);
      const family = [...ctx.roles].every((x) => x === "student" || x === "parent");
      const list = searchHelp(articlesFor({ family, admin: ctx.perms.has("settings.manage") }), (req.search ?? "").slice(0, 100));
      return { articles: list.map((a) => ({ slug: a.slug, section: a.section, title: a.title, summary: a.summary, steps: a.steps, paths: a.links.map((l) => l.href) })) };
    },
  });
}
