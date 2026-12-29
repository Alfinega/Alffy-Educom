import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { challengeView } from "@/lib/practice";
import { DIFFICULTY_LABEL, LANGUAGE_LABEL } from "@/lib/practice-rules";
import { errorMessage } from "@/lib/app-api";
import { RowAction } from "@/components/quick-form";
import { TaskText } from "@/components/task-text";
import { showChallenge } from "../actions";
import { Workspace } from "./workspace";
import { fill, tMessage } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Coding practice") };
}

export default async function ChallengePage({ params }: { params: Promise<{ key: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("learning.teach", "learning.study");
  const back = <Link href="/lab/practice" className="text-sm text-stone-500">{t("← Coding practice")}</Link>;
  let c: Awaited<ReturnType<typeof challengeView>>;
  try { c = await challengeView(ctx, decodeURIComponent((await params).key)); } catch (e) { return <div className="space-y-2">{back}<p>{tMessage(t, errorMessage(e))}</p></div>; }
  return (
    <div className="space-y-4">
      <div>{back}<h1 className="h1">{c.title}</h1>
        <p className="muted">{LANGUAGE_LABEL[c.language]} · {t(DIFFICULTY_LABEL[c.difficulty])} · {fill(t("%s points"), c.points)}{c.solved ? ` · ${t("Solved")}` : ""}{!c.live ? t(" · hidden from students") : ""}</p></div>
      <div className="grid items-start gap-4 lg:grid-cols-[2fr_3fr]">
        <section className="card space-y-3"><h2 className="h2">{t("The task")}</h2><TaskText text={c.prompt} />
          {!c.scored && <p className="muted text-xs">{t("You can try it, but only students earn points.")}</p>}
          {c.editable && <RowAction action={showChallenge} hidden={{ key: c.key, live: c.live ? "0" : "1" }} label={c.live ? t("Hide from students") : t("Show to students")} />}
        </section>
        <Workspace id={c.key} language={c.language} functionName={c.functionName} startCode={c.lastCode ?? c.starterCode} resetCode={c.starterCode} cases={c.cases} explanation={c.explanation} />
      </div>
    </div>
  );
}
