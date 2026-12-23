import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { articlesFor } from "@/lib/help-articles";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Help") };
}

export default async function HelpArticlePage({ params }: PageProps<"/help/[slug]">) {
  const { t } = await getT();
  const ctx = await requireCtx();
  const { slug } = await params;
  const family = [...ctx.roles].every((r) => r === "student" || r === "parent");
  const a = articlesFor({ family, admin: ctx.perms.has("settings.manage") }).find((x) => x.slug === slug);
  if (!a) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/help" className="text-sm text-stone-500">{t("← Help centre")}</Link>
      <div><p className="muted text-xs uppercase tracking-wide">{t(a.section)}</p><h1 className="h1">{t(a.title)}</h1><p className="text-stone-700">{t(a.summary)}</p></div>
      <ol className="card list-decimal space-y-2 pl-8 text-sm">{a.steps.map((x, i) => <li key={i}>{t(x)}</li>)}</ol>
      <div className="flex flex-wrap gap-2">{a.links.map((l) => <Link key={l.href} href={l.href} className="btn-secondary btn-sm">{t(l.label)}</Link>)}</div>
    </div>
  );
}
