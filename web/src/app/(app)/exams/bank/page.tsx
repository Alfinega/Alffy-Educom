import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { bankSubjects, listBank } from "@/lib/question-bank";
import { canApproveGrades } from "@/lib/scope";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { addBankQuestion, removeBankQuestion } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Question bank") };
}
const letter = (i: number) => String.fromCharCode(65 + i);
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function QuestionBank({ searchParams }: PageProps<"/exams/bank">) {
  const { t } = await getT();
  const ctx = await requirePage("learning.teach");
  requireModule(ctx, "exams");
  const sp = await searchParams;
  const mine = await bankSubjects(ctx);
  const subjects = await db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects)
    .where(and(eq(s.subjects.schoolId, ctx.school.id), mine ? inArray(s.subjects.id, mine.length ? mine : ["00000000-0000-0000-0000-000000000000"]) : undefined)).orderBy(s.subjects.name);
  const levels = await db.select({ id: s.levels.id, name: s.levels.name }).from(s.levels).where(eq(s.levels.schoolId, ctx.school.id)).orderBy(s.levels.sortOrder);
  const f = { subjectId: subjects.find((x) => x.id === one(sp.subject))?.id, levelId: levels.find((x) => x.id === one(sp.level))?.id, kind: ["mcq", "short"].includes(one(sp.kind) ?? "") ? one(sp.kind) : undefined, search: one(sp.q)?.slice(0, 100) };
  const items = await listBank(ctx, f);
  const subjectName = new Map(subjects.map((x) => [x.id, x.name])), levelName = new Map(levels.map((x) => [x.id, x.name]));
  const approver = new Map<string, boolean>();
  for (const id of new Set(items.map((i) => i.subjectId))) approver.set(id, await canApproveGrades(ctx, id));

  return (
    <div className="space-y-6">
      <div><Link href="/exams" className="text-sm text-stone-500">{t("← Exams")}</Link>
        <h1 className="h1">{t("Question bank")}</h1>
        <p className="muted">{t("Questions shared by everyone who teaches a subject. Add them to any draft exam from the exam's page.")}</p></div>

      <form className="card grid gap-3 sm:grid-cols-5" method="get">
        <div><label className="label" htmlFor="subject">{t("Subject")}</label><select id="subject" name="subject" className="input" defaultValue={f.subjectId ?? ""}><option value="">{t("All")}</option>{subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div><label className="label" htmlFor="level">{t("Class level")}</label><select id="level" name="level" className="input" defaultValue={f.levelId ?? ""}><option value="">{t("All")}</option>{levels.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div><label className="label" htmlFor="kind">{t("Type")}</label><select id="kind" name="kind" className="input" defaultValue={f.kind ?? ""}><option value="">{t("All")}</option><option value="mcq">{t("Multiple choice")}</option><option value="short">{t("Short answer")}</option></select></div>
        <div><label className="label" htmlFor="q">{t("Words")}</label><input id="q" name="q" className="input" defaultValue={f.search ?? ""} /></div>
        <div className="flex items-end"><button className="btn-secondary w-full" type="submit">{t("Show")}</button></div>
      </form>

      {subjects.length > 0 ? (
        <ActionForm action={addBankQuestion} resetOnSuccess className="card space-y-3">
          <h2 className="font-semibold">{t("Add a question")}</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <div><label className="label" htmlFor="subjectId">{t("Subject")}</label><select id="subjectId" name="subjectId" className="input" required defaultValue={f.subjectId ?? ""}><option value="">{t("Choose…")}</option>{subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><FormFieldError name="subjectId" /></div>
            <div><label className="label" htmlFor="levelId">{t("Class level")}</label><select id="levelId" name="levelId" className="input"><option value="">{t("Any")}</option>{levels.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
            <div><label className="label" htmlFor="topic">{t("Topic (optional)")}</label><input id="topic" name="topic" maxLength={120} className="input" /></div>
            <div><label className="label" htmlFor="bkind">{t("Type")}</label><select id="bkind" name="kind" className="input"><option value="mcq">{t("Multiple choice")}</option><option value="short">{t("Short answer")}</option></select></div>
            <div><label className="label" htmlFor="marks">{t("Marks")}</label><input id="marks" name="marks" type="number" min={1} max={50} defaultValue={1} className="input" /></div>
            <div className="sm:col-span-3"><label className="label" htmlFor="answer">{t("Right answer (letter for multiple choice; marking guide for short)")}</label><input id="answer" name="answer" className="input" /></div>
            <div className="sm:col-span-4"><label className="label" htmlFor="prompt">{t("Question")}</label><textarea id="prompt" name="prompt" className="input min-h-20" required /><FormFieldError name="prompt" /></div>
            <div className="sm:col-span-4"><label className="label" htmlFor="options">{t("Options, one per line (multiple choice only)")}</label><textarea id="options" name="options" className="input min-h-24" /></div>
          </div>
          <Submit>{t("Add to bank")}</Submit>
        </ActionForm>
      ) : <p className="card muted">{t("You have no subjects assigned to teach, so there is no bank to show.")}</p>}

      <section className="space-y-3">
        <h2 className="font-semibold">{items.length === 1 ? t("1 question") : fill(t("%s questions"), items.length)}</h2>
        {items.map((q) => (
          <div key={q.id} className="card space-y-1 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><b>{q.prompt}</b>
              <span className="muted whitespace-nowrap text-xs">{subjectName.get(q.subjectId)}{q.levelId ? ` · ${levelName.get(q.levelId) ?? ""}` : ""}{q.topic ? ` · ${q.topic}` : ""} · {q.marks === 1 ? t("1 mark") : fill(t("%s marks"), q.marks)} · {q.timesUsed === 1 ? t("used once") : fill(t("used %s times"), q.timesUsed)}</span></div>
            {q.kind === "mcq" ? <ol className="ml-1">{q.options.map((o, i) => <li key={i} className={String(i) === q.answer ? "font-semibold text-green-700" : ""}>{letter(i)}. {o}{String(i) === q.answer ? " ✓" : ""}</li>)}</ol>
              : <p className="muted">{t("Short answer")}{q.answer ? fill(t(" · marking guide: %s"), q.answer) : ""}</p>}
            {(q.createdBy === ctx.user.id || approver.get(q.subjectId)) && <RowAction action={removeBankQuestion} hidden={{ itemId: q.id }} label={t("Remove")} />}
          </div>
        ))}
        {!items.length && <p className="muted">{t("No questions match.")}</p>}
      </section>
    </div>
  );
}
