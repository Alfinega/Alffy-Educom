import type { Metadata } from "next";
import Link from "next/link";
import { requireCtx } from "@/lib/auth";
import { articlesFor, HELP_SECTIONS, searchHelp } from "@/lib/help-articles";

export const metadata: Metadata = { title: "Help centre" };

export default async function Help({ searchParams }: PageProps<"/help">) {
  const ctx = await requireCtx();
  const q = typeof (await searchParams).q === "string" ? String((await searchParams).q).slice(0, 100) : "";
  const family = [...ctx.roles].every((r) => r === "student" || r === "parent");
  const list = searchHelp(articlesFor({ family, admin: ctx.perms.has("settings.manage") }), q);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Help centre</h1><p className="muted">Short guides to each part of EDUCOM. Still stuck? Ask your school&apos;s administrator.</p></div>
      <form method="get" className="card flex flex-wrap items-end gap-3">
        <div className="min-w-60 flex-1"><label className="label" htmlFor="q">Search the guides</label><input id="q" name="q" defaultValue={q} className="input" placeholder="e.g. report cards" /></div>
        <button className="btn-secondary" type="submit">Search</button>
      </form>
      {HELP_SECTIONS.map((sec) => {
        const items = list.filter((a) => a.section === sec);
        if (!items.length) return null;
        return (
          <section key={sec} className="space-y-2">
            <h2 className="font-semibold">{sec}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((a) => <Link key={a.slug} href={`/help/${a.slug}`} className="card block hover:border-brand-300"><b>{a.title}</b><p className="muted text-sm">{a.summary}</p></Link>)}
            </div>
          </section>
        );
      })}
      {!list.length && <p className="card muted">No guide matches &ldquo;{q}&rdquo;. Try fewer words.</p>}
    </div>
  );
}
