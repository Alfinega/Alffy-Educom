import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { mayAsk, mayGiveFeedback, myTeachers } from "@/lib/questions";
import { AskForm } from "../forms";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Ask or give feedback") };
}

export default async function NewQuestion({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("learning.study", "portal", "hr.self");
  const teachers = await myTeachers(ctx), want = (await searchParams).kind;
  return (
    <div className="max-w-2xl space-y-4">
      <div><Link href="/questions" className="text-sm text-stone-500">{t("← Questions and feedback")}</Link><h1 className="h1">{t("Ask or give feedback")}</h1></div>
      {mayAsk(ctx) && !teachers.length && <p className="card text-sm">{t("Your class has no teachers listed yet, so you can only send feedback.")}</p>}
      <AskForm feedback={mayGiveFeedback(ctx)} start={want === "feedback" || !teachers.length ? "feedback" : "question"} teachers={teachers.map((x) => ({ value: `${x.userId}|${x.subjectId}`, label: `${x.subject}: ${x.name}` }))} />
    </div>
  );
}
