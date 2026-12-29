import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { ChallengeForm } from "./challenge-form";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Add a challenge") };
}

export default async function NewChallenge() {
  const { t } = await getT();
  await requirePage("learning.teach");
  return (
    <div className="max-w-3xl space-y-4">
      <div><Link href="/lab/practice" className="text-sm text-stone-500">{t("← Coding practice")}</Link><h1 className="h1">{t("Add a challenge")}</h1>
        <p className="muted">{t("Students at your school see it straight away. Try it yourself after saving, and hide it if something is wrong.")}</p></div>
      <ChallengeForm />
    </div>
  );
}
