import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { CompetitionForm } from "../competition-form";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Add a competition") };
}

export default async function NewCompetition() {
  const { t } = await getT();
  const ctx = await requirePage("learning.teach");
  return (
    <div className="max-w-3xl space-y-4">
      <div><Link href="/competitions" className="text-sm text-stone-500">{t("← School competitions")}</Link><h1 className="h1">{t("Add a competition")}</h1>
        <p className="muted">{t("Everyone at the school can read it. You choose the team after saving.")}</p></div>
      <CompetitionForm currency={ctx.school.currency} />
    </div>
  );
}
