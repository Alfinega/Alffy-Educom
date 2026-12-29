import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { competitionView } from "@/lib/competitions";
import { idParam } from "@/lib/ids";
import { CompetitionForm } from "../../competition-form";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Change the competition") };
}

export default async function EditCompetition({ params }: PageProps<"/competitions/[id]/edit">) {
  const { t } = await getT();
  const ctx = await requirePage("learning.teach");
  const c = await competitionView(ctx, idParam((await params).id)).catch(() => null);
  if (!c?.manage) notFound();
  return (
    <div className="max-w-3xl space-y-4">
      <div><Link href={`/competitions/${c.id}`} className="text-sm text-stone-500">← {c.name}</Link><h1 className="h1">{t("Change the competition")}</h1></div>
      <CompetitionForm currency={ctx.school.currency} value={{ id: c.id, kind: c.kind, name: c.name, organiser: c.organiser, details: c.details, stages: c.stages, categories: c.categories, fee: c.fee }} />
    </div>
  );
}
