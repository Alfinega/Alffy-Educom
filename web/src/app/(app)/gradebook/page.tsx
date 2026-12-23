import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, max } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { learnersTaking, loadSheet } from "@/lib/gradebook";
import { subjectOffered } from "@/lib/onboarding-plan";
import { currentTerm, streamLabel, streamsOf, termsOf } from "@/lib/queries";
import { canApproveGrades, canEnterGrades, gradableScope } from "@/lib/scope";
import { LscSheet } from "./sheet";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Competency scores") };
}

export default async function Gradebook({ searchParams }: PageProps<"/gradebook">) {
  const { t } = await getT();
  const ctx = await requirePage("grades.enter");
  requireModule(ctx, "grading");
  const sp = await searchParams;
  const [terms, allStreams, subjects, scope, cur] = await Promise.all([
    termsOf(ctx.school.id), streamsOf(ctx.school.id),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)),
    gradableScope(ctx), currentTerm(ctx.school.id),
  ]);
  const streams = allStreams.filter((x) => x.curriculum === "lsc" && (!scope || scope.departments.length > 0 || scope.pairs.some((p) => p.streamId === x.id)));
  const termId = typeof sp.term === "string" ? sp.term : cur?.id ?? "";
  const streamId = typeof sp.stream === "string" ? sp.stream : "";
  const subjectId = typeof sp.subject === "string" ? sp.subject : "";
  const term = terms.find((tv) => tv.id === termId);
  const stream = streams.find((x) => x.id === streamId);
  const subject = subjects.find((x) => x.id === subjectId);
  const mySubjects = subjects.filter((x) => subjectOffered(x.stages) && (!stream || x.stages.length === 0 || x.stages.includes(stream.stage))
    && (!scope || scope.departments.includes(x.department) || scope.pairs.some((p) => p.subjectId === x.id && (!stream || p.streamId === stream.id))));

  let body: React.ReactNode = <div className="card muted">{t("Choose a term, class and subject.")}</div>;
  if (term && stream && subject) {
    if (!(await canEnterGrades(ctx, stream.id, subject.id))) {
      body = <div className="card text-sm text-red-700">{t("You can only enter scores for your own classes and subjects.")}</div>;
    } else {
      const [topics, learners, loaded, approver, [{ last }]] = await Promise.all([
        db.select().from(s.curriculumTopics).where(and(eq(s.curriculumTopics.subjectId, subject.id), eq(s.curriculumTopics.levelId, stream.levelId), eq(s.curriculumTopics.term, term.number)))
          .orderBy(asc(s.curriculumTopics.sortOrder), asc(s.curriculumTopics.title)),
        learnersTaking(ctx.school.id, stream.id, term.yearId, stream.levelId, subject),
        loadSheet(term.id, stream.id, subject.id),
        canApproveGrades(ctx, subject.id),
        db.select({ last: max(s.terms.number) }).from(s.terms).where(eq(s.terms.yearId, term.yearId)),
      ]);
      const score = new Map(loaded.scores.map((x) => [`${x.studentId}|${x.topicId}`, Number(x.score).toFixed(1)]));
      const note = new Map(loaded.notes.map((n) => [n.studentId, n]));
      body = !topics.length ? (
        <div className="card text-sm">{t("No topics for")}{" "}{subject.name}, {stream.level}{t(", term")}{" "}{term.number}{" "}{t("yet. Add them on")}{" "}<Link className="text-brand-700 underline" href={`/curriculum/topics?subject=${subject.id}&level=${stream.levelId}`}>{t("Topics and competencies")}</Link> first.</div>
      ) : (
        <LscSheet
          key={`${term.id}${stream.id}${subject.id}`}
          ids={{ termId: term.id, streamId: stream.id, subjectId: subject.id }}
          title={`${subject.name} · ${streamLabel(stream)} · ${term.name} ${term.year}`}
          topics={topics.map((tv) => ({ id: tv.id, title: tv.title, competency: tv.competency }))}
          rows={learners.map((l) => {
            const n = note.get(l.id);
            return {
              studentId: l.id, name: `${l.last}, ${l.first}`, no: l.no,
              scores: Object.fromEntries(topics.map((tv) => [tv.id, score.get(`${l.id}|${tv.id}`) ?? ""])),
              genericSkills: n?.genericSkills ?? "", remark: n?.remark ?? "", endOfYear: n?.endOfYear == null ? "" : Number(n.endOfYear).toFixed(1),
            };
          })}
          status={loaded.sheet?.status ?? null}
          sheetId={loaded.sheet?.id ?? null}
          approver={approver}
          readOnly={!term.isActive || !!ctx.readOnly}
          lastTerm={term.number === last}
          publishingAuto={ctx.school.settings.grading.publishing === "auto"}
        />
      );
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("Competency scores")}</h1>
        <p className="muted">{t("For classes on the Lower Secondary Curriculum: each learner's score for each topic of the term, on the 0 to 3 scale, with a generic skills comment and remark per subject. In the last term, add the end-of-year assessment; the year's level is")}{" "}{ctx.school.settings.lsc?.courseworkWeight ?? 20}{t("% coursework and")}{" "}{100 - (ctx.school.settings.lsc?.courseworkWeight ?? 20)}{t("% end of year. Learners are not ranked.")}{" "}<Link className="text-brand-700 underline" href="/gradebook/projects">{t("Project work")}</Link></p>
      </div>
      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="g-term">{t("Term")}</label>
          <select id="g-term" name="term" defaultValue={termId} className="input w-auto">
            {terms.map((tv) => <option key={tv.id} value={tv.id}>{tv.name} {tv.year}{tv.isActive ? "" : t(" (closed)")}</option>)}
          </select></div>
        <div><label className="label" htmlFor="g-stream">{t("Class")}</label>
          <select id="g-stream" name="stream" defaultValue={streamId} className="input w-auto">
            <option value="">{t("Choose…")}</option>
            {streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}
          </select></div>
        <div><label className="label" htmlFor="g-subject">{t("Subject")}</label>
          <select id="g-subject" name="subject" defaultValue={subjectId} className="input w-auto">
            <option value="">{t("Choose…")}</option>
            {mySubjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select></div>
        <button className="btn">{t("Open sheet")}</button>
      </form>
      {!streams.length && <p className="muted">{t("No class follows the Lower Secondary Curriculum yet")}{ctx.perms.has("settings.manage") ? <>{t(". Switch S1 to S4 on")}{" "}<Link className="text-brand-700 underline" href="/curriculum">{t("Curriculum and subjects")}</Link>.</> : "."}</p>}
      {body}
    </div>
  );
}
