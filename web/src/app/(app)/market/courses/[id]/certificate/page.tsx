import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireModule, requirePage } from "@/lib/auth";
import { certificate } from "@/lib/courses";
import { idParam } from "@/lib/ids";
import { PrintButton } from "@/components/print-button";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dateLocale } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Certificate of completion") };
}

/** The certificate of a finished course (C-EDU-114), to print or save as a PDF. It says plainly what it is not. */
export default async function Certificate({ params, searchParams }: PageProps<"/market/courses/[id]/certificate">) {
  const { t, locale } = await getT();
  const ctx = await requirePage("market.use", "market.manage");
  requireModule(ctx, "marketplace");
  const id = idParam((await params).id), who = (await searchParams).for;
  const c = await certificate(ctx, id, typeof who === "string" ? idParam(who) : ctx.user.id);
  if (!c) notFound();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden"><Link href={`/market/courses/${id}`} className="text-sm text-stone-500">← {c.course}</Link><PrintButton /></div>
      <article className="mx-auto max-w-3xl rounded-xl border-4 border-double border-brand-700 bg-white p-8 text-center text-stone-900 sm:p-14">
        <p className="text-lg font-semibold">{ctx.school.name}</p>
        <h1 className="mt-6 text-3xl font-bold text-brand-800">{t("Certificate of completion")}</h1>
        <p className="mt-8 text-stone-600">{t("This is to say that")}</p>
        <p className="mt-2 text-2xl font-semibold">{c.learner}</p>
        <p className="mt-4 text-stone-600">{fill(t("finished all %s lessons of the course"), c.lessons)}</p>
        <p className="mt-2 text-xl font-semibold">{c.course}</p>
        <div className="mt-10 grid gap-4 text-sm sm:grid-cols-3">
          <p><span className="block text-stone-500">{t("Finished on")}</span>{c.finishedAt.toLocaleDateString(dateLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kampala" })}</p>
          <p><span className="block text-stone-500">{t("Course by")}</span>{c.creator}</p>
          <p><span className="block text-stone-500">{t("Certificate number")}</span><span className="font-mono">{c.number}</span></p>
        </div>
        <p className="mt-10 text-xs text-stone-500">{t("Given for finishing a school course on EDUCOM. It isn't a UNEB or other national certificate.")}</p>
      </article>
    </div>
  );
}
