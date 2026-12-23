import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { canEditSubjects } from "@/lib/curriculum-access";
import { topicsWithOutcomes } from "@/lib/curriculum-data";
import { subjectOffered } from "@/lib/onboarding-plan";
import { levelsOf } from "@/lib/queries";
import { KIND_LABEL, OUTCOME_KINDS, type OutcomeKind } from "@/lib/curriculum-sheet";
import { QuickForm, RowAction, type Field } from "@/components/quick-form";
import { ImportTopicsForm } from "./import-form";
import { addOutcome, removeOutcome, removeTopic, saveTopic } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Topics and competencies") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function TopicsPage({ searchParams }: PageProps<"/curriculum/topics">) {
  const { t } = await getT();
  const ctx = await requirePage("settings.manage", "grades.enter");
  const q = await searchParams;
  const pick = (v: string | string[] | undefined) => (typeof v === "string" && UUID.test(v) ? v : null);
  const [allSubjects, allLevels, counts] = await Promise.all([
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)),
    levelsOf(ctx.school.id),
    db.select({ subjectId: s.curriculumTopics.subjectId, levelId: s.curriculumTopics.levelId, n: sql<number>`count(*)::int` })
      .from(s.curriculumTopics).where(eq(s.curriculumTopics.schoolId, ctx.school.id)).groupBy(s.curriculumTopics.subjectId, s.curriculumTopics.levelId),
  ]);
  const subjects = allSubjects.filter((x) => subjectOffered(x.stages));
  // Topics follow the competency-based classes first; other classes can still hold topics.
  const lscLevels = allLevels.filter((l) => l.curriculum === "lsc");
  const levels = lscLevels.length ? [...lscLevels, ...allLevels.filter((l) => l.curriculum !== "lsc")] : allLevels;
  const subjectId = pick(q.subject) && subjects.some((x) => x.id === q.subject) ? (q.subject as string) : null;
  const levelId = pick(q.level) && levels.some((l) => l.id === q.level) ? (q.level as string) : null;
  const subject = subjects.find((x) => x.id === subjectId);
  const level = levels.find((l) => l.id === levelId);
  const can = canEditSubjects(ctx);
  const canEdit = !ctx.readOnly && !!subject && can(subject.department);
  const canImport = !ctx.readOnly && (ctx.perms.has("settings.manage") || subjects.some((x) => can(x.department)));
  const topics = subject && level ? await topicsWithOutcomes(ctx.school.id, { subjectId: subject.id, levelId: level.id }) : [];
  const count = new Map(counts.map((c) => [`${c.subjectId}|${c.levelId}`, c.n]));
  const summaryLevels = lscLevels.length ? lscLevels : allLevels;
  const exportQs = new URLSearchParams({ ...(subjectId ? { subject: subjectId } : {}), ...(levelId ? { level: levelId } : {}) }).toString();

  const topicFields = (tv?: (typeof topics)[number]): Field[] => [
    { name: "term", label: "Term", type: "select", required: true, defaultValue: tv?.term ?? 1, options: [1, 2, 3].map((n) => ({ value: String(n), label: `Term ${n}` })) },
    { name: "theme", label: "Theme", defaultValue: tv?.theme ?? "" },
    { name: "title", label: "Topic", required: true, defaultValue: tv?.title },
    { name: "periods", label: "Periods", type: "number", defaultValue: tv?.periods ?? "" },
    { name: "competency", label: "Competency", type: "textarea", required: true, wide: true, defaultValue: tv?.competency, placeholder: "The learner should be able to …" },
  ];
  const outcomeFields: Field[] = [
    { name: "subtopic", label: "Sub-topic" },
    { name: "text", label: "Learning outcome", required: true, wide: true, placeholder: "The learner should be able to …" },
    ...OUTCOME_KINDS.map((k): Field => ({ name: `kind_${k}`, label: t(KIND_LABEL[k]), type: "checkbox" })),
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm"><Link href="/curriculum" className="text-brand-700 underline">{t("Curriculum and subjects")}</Link></p>
        <h1 className="h1">{t("Topics and competencies")}</h1>
        <p className="muted">{t("The topics each class covers in each term, with the competency the learner should reach and the learning outcomes under it. Teachers will score learners against these topics on the 1 to 3 scale. Load a whole syllabus from Excel, or add topics one by one.")}</p>
      </div>

      <form method="get" className="card flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="f-subject">{t("Subject")}</label>
          <select id="f-subject" name="subject" className="input" defaultValue={subjectId ?? ""}>
            <option value="">{t("Choose…")}</option>
            {subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-level">{t("Class")}</label>
          <select id="f-level" name="level" className="input" defaultValue={levelId ?? ""}>
            <option value="">{t("Choose…")}</option>
            {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
        <button type="submit" className="btn">{t("Show topics")}</button>
      </form>

      {subject && level ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="h2">{subject.name}, {level.name}</h2>
            <a className="btn-secondary btn-sm" href={`/api/curriculum/sheet?${exportQs}`}>{t("Download as Excel")}</a>
          </div>
          {!canEdit && <p className="muted text-sm">{t("Only an admin or the head of the")}{" "}{subject.department}{" "}{t("department can change these topics.")}</p>}
          {[1, 2, 3].map((term) => {
            const list = topics.filter((tv) => tv.term === term);
            return (
              <div key={term} className="card space-y-3">
                <h3 className="font-semibold">{t("Term")}{" "}{term}</h3>
                {!list.length && <p className="muted text-sm">{t("No topics for term")}{" "}{term} yet.</p>}
                {list.map((tv) => (
                  <article key={tv.id} className="space-y-2 border-t border-stone-200 pt-3 first:border-t-0 first:pt-0" data-testid="topic">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        {tv.theme && <p className="muted text-xs uppercase tracking-wide">{tv.theme}</p>}
                        <p className="font-medium">{tv.title}{tv.periods != null && <span className="muted text-sm"> · {tv.periods} periods</span>}</p>
                        <p className="text-sm"><span className="font-medium">{t("Competency:")}</span> {tv.competency}</p>
                      </div>
                      {canEdit && <RowAction action={removeTopic} hidden={{ id: tv.id }} label={t("Remove topic")} />}
                    </div>
                    {tv.outcomes.length > 0 && (
                      <ul className="space-y-1 text-sm">
                        {tv.outcomes.map((o) => (
                          <li key={o.id} className="flex flex-wrap items-center gap-2">
                            <span>{o.subtopic && <span className="muted">{o.subtopic}: </span>}{o.text}</span>
                            {o.kinds.map((k) => <span key={k} className="badge" title={t(KIND_LABEL[k as OutcomeKind])}>{k}</span>)}
                            {canEdit && <RowAction action={removeOutcome} hidden={{ id: o.id }} label={t("Remove")} className="btn-secondary btn-sm" />}
                          </li>
                        ))}
                      </ul>
                    )}
                    {canEdit && (
                      <details className="text-sm"><summary className="cursor-pointer">{t("Edit topic or add a learning outcome")}</summary>
                        <div className="space-y-4 pt-2">
                          <QuickForm action={saveTopic} reset={false} hidden={{ id: tv.id, subjectId: subject.id, levelId: level.id }} cols={4} submit={t("Save topic")} fields={topicFields(tv)} />
                          <QuickForm action={addOutcome} hidden={{ topicId: tv.id }} cols={4} submit={t("Add learning outcome")} fields={outcomeFields} />
                        </div>
                      </details>
                    )}
                  </article>
                ))}
              </div>
            );
          })}
          {canEdit && <QuickForm action={saveTopic} title={fill(t("Add a topic to %s, %s"), subject.name, level.name)} hidden={{ subjectId: subject.id, levelId: level.id }} cols={4} submit={t("Add topic")} fields={topicFields()} />}
        </section>
      ) : (
        <section className="card space-y-3">
          <h2 className="h2">{t("Topics loaded so far")}</h2>
          <div className="overflow-x-auto">
            <table className="table text-sm">
              <thead><tr><th>{t("Subject")}</th>{summaryLevels.map((l) => <th key={l.id}>{l.name}</th>)}</tr></thead>
              <tbody>{subjects.map((x) => (
                <tr key={x.id}>
                  <td className="font-medium">{x.name}</td>
                  {summaryLevels.map((l) => {
                    const n = count.get(`${x.id}|${l.id}`) ?? 0;
                    return <td key={l.id}><Link className={n ? "text-brand-700 underline" : "muted"} href={`/curriculum/topics?subject=${x.id}&level=${l.id}`}>{n || "–"}</Link></td>;
                  })}
                </tr>))}
              {!subjects.length && <tr><td colSpan={summaryLevels.length + 1} className="py-6 text-center text-stone-500">{t("No subjects yet. Add them on Curriculum and subjects.")}</td></tr>}</tbody>
            </table>
          </div>
        </section>
      )}

      {canImport && (
        <section className="card space-y-3">
          <h2 className="h2">{t("Import from Excel")}</h2>
          <p className="muted text-sm">{t("Download the template, fill in one row per learning outcome, then upload it here. Checking a file changes nothing. Importing adds new topics and outcomes and updates the competency, theme and periods of topics already here; it never deletes. Use the school code or UNEB code for the subject and the class name (for example S1).")}</p>
          <p className="flex flex-wrap gap-2">
            <a className="btn-secondary btn-sm" href={`/api/curriculum/sheet?kind=template${exportQs ? `&${exportQs}` : ""}`}>{t("Download the template")}</a>
            <a className="btn-secondary btn-sm" href="/api/curriculum/sheet">{t("Download all topics")}</a>
          </p>
          <ImportTopicsForm />
        </section>
      )}
    </div>
  );
}
