import type { Metadata } from "next";
import Link from "next/link";
import { requireCtx } from "@/lib/auth";
import { articlesFor, HELP_SECTIONS, searchHelp } from "@/lib/help-articles";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Help centre") };
}

export default async function Help({ searchParams }: PageProps<"/help">) {
  const { t } = await getT();
  const ctx = await requireCtx();
  const q = typeof (await searchParams).q === "string" ? String((await searchParams).q).slice(0, 100) : "";
  const family = [...ctx.roles].every((r) => r === "student" || r === "parent");
  // Searched in the reader's language and in English, so either wording finds a guide (C-EDU-102).
  const mine = articlesFor({ family, admin: ctx.perms.has("settings.manage") });
  const shown = mine.map((a) => ({ ...a, title: t(a.title), summary: t(a.summary), steps: a.steps.map(t) }));
  const hits = new Set([...searchHelp(shown, q), ...searchHelp(mine, q)].map((a) => a.slug));
  const list = shown.filter((a) => hits.has(a.slug));
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Help centre")}</h1><p className="muted">{t("Short guides to each part of EDUCOM. Still stuck? Ask your school's administrator.")}</p></div>
      <form method="get" className="card flex flex-wrap items-end gap-3">
        <div className="min-w-60 flex-1"><label className="label" htmlFor="q">{t("Search the guides")}</label><input id="q" name="q" defaultValue={q} className="input" placeholder={t("e.g. report cards")} /></div>
        <button className="btn-secondary" type="submit">{t("Search")}</button>
      </form>
      {HELP_SECTIONS.map((sec) => {
        const items = list.filter((a) => a.section === sec);
        if (!items.length) return null;
        return (
          <section key={sec} className="space-y-2">
            <h2 className="font-semibold">{t(sec)}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((a) => <Link key={a.slug} href={`/help/${a.slug}`} className="card block hover:border-brand-300"><b>{a.title}</b><p className="muted text-sm">{a.summary}</p></Link>)}
            </div>
          </section>
        );
      })}
      {!list.length && <p className="card muted">{t("No guide matches “")}{q}{t("”. Try fewer words.")}</p>}
    </div>
  );
}
