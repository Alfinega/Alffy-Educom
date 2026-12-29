import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";
import { browseLibrary } from "@/lib/video-library";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("EDUCOM's video library") };
}
const PAGE = 30;

/** Teachers look through EDUCOM's own videos and add one to a class (C-EDU-124). */
export default async function Library({ searchParams }: { searchParams: Promise<{ q?: string | string[]; subject?: string | string[]; level?: string | string[]; page?: string | string[] }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!ctx.perms.has("learning.teach") && !ctx.perms.has("settings.manage")) redirect("/videos");
  const sp = await searchParams, one = (v?: string | string[]) => (typeof v === "string" ? v.slice(0, 120) : "");
  const f = { q: one(sp.q), subject: one(sp.subject), level: one(sp.level) }, page = Math.min(1000, Math.max(1, Number.parseInt(one(sp.page), 10) || 1));
  const r = await browseLibrary(ctx, { ...f, limit: PAGE, offset: (page - 1) * PAGE });
  const to = (n: number) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(n) })}`;
  return (
    <div className="space-y-6">
      <p><Link href="/videos" className="text-sm underline">{t("All videos")}</Link></p>
      <div><h1 className="h1">{t("EDUCOM's video library")}</h1><p className="muted">{t("Videos EDUCOM has checked, by subject and class. Watch one first, then add it to your classes.")}</p></div>
      <form className="card flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1"><label className="label" htmlFor="q">{t("Search")}</label><input id="q" name="q" type="search" maxLength={100} defaultValue={f.q} className="input" /></div>
        <div><label className="label" htmlFor="ls">{t("Subject")}</label><select id="ls" name="subject" defaultValue={f.subject} className="input w-auto"><option value="">{t("All")}</option>{r.subjects.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label className="label" htmlFor="ll">{t("Class")}</label><select id="ll" name="level" defaultValue={f.level} className="input w-auto"><option value="">{t("All")}</option>{r.levels.map((x) => <option key={x}>{x}</option>)}</select></div>
        <button className="btn-secondary">{t("Search")}</button>
      </form>
      {r.videos.length ? <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="library">{r.videos.map((v) => (
        <li key={v.id} className="card space-y-1"><Link href={`/videos/library/${v.id}`} className="font-semibold underline">{v.title}</Link>
          <p className="muted text-sm">{[v.subject, v.levels.join(", "), v.topic].filter(Boolean).join(" · ")}</p><p className="text-sm text-stone-500">{fill(t("Made by %s"), v.credit)}</p></li>))}</ul>
        : <p className="card muted">{f.q || f.subject || f.level ? t("No videos match. Try other words, or another subject or class.") : t("The library is empty for now. Videos appear here as EDUCOM adds them.")}</p>}
      {r.total > PAGE && <nav className="flex items-center gap-3 text-sm">{page > 1 && <Link className="btn-secondary" href={to(page - 1)}>{t("Previous")}</Link>}<span>{page} / {Math.ceil(r.total / PAGE)}</span>{page * PAGE < r.total && <Link className="btn-secondary" href={to(page + 1)}>{t("Next")}</Link>}</nav>}
    </div>
  );
}
