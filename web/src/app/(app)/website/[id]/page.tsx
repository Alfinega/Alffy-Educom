import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getPage, maySiteEdit, siteCode } from "@/lib/site";
import { HOME } from "@/lib/site-rules";
import { errorMessage } from "@/lib/app-api";
import { RowAction } from "@/components/quick-form";
import { deleteSitePage, publishSitePage } from "../actions";
import { PageEditor } from "./editor";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Website page") };
}

export default async function WebsitePage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!maySiteEdit(ctx)) redirect("/dashboard");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let p: Awaited<ReturnType<typeof getPage>>;
  try { p = await getPage(ctx, id); } catch (e) { return <div className="space-y-2"><Link href="/website" className="text-sm text-stone-500">{t("← School website")}</Link><p>{errorMessage(e)}</p></div>; }
  const base = `/sites/${siteCode(ctx.school.code)}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><Link href="/website" className="text-sm text-stone-500">{t("← School website")}</Link>
        <span className="flex items-center gap-2 text-sm"><span className="muted">{p.published ? t("Published") : t("Draft: only you can see it here")}</span>
          <RowAction action={publishSitePage} hidden={{ id: p.id, published: p.published ? "0" : "1" }} label={p.published ? t("Unpublish") : t("Publish")} />
          <RowAction action={deleteSitePage} hidden={{ id: p.id }} label={t("Delete page")} /></span></div>
      <PageEditor id={p.id} title={p.title} slug={p.slug} blocks={p.blocks} inMenu={p.inMenu} version={p.version} isHome={p.slug === HOME} previewHref={p.slug === HOME ? base : `${base}/${p.slug}`} />
      {!p.published && <p className="muted text-sm">{t("\"See it\" only works once the page is published.")}</p>}
    </div>
  );
}
