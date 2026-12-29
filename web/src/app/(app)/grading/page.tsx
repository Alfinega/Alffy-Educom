import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { currentTerm, streamsOf, streamLabel, termsOf } from "@/lib/queries";
import { canApproveGrades, canEnterGrades, gradableScope } from "@/lib/scope";
import { testMarksOf, testsOf } from "@/lib/class-tests-read";
import { testsElsewhere } from "@/lib/class-tests-admin";
import { gradingFor, scaleOf } from "@/lib/grade-scales";
import { GradeSheet } from "./sheet";
import { getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Grading") };
}

export default async function Grading({ searchParams }: PageProps<"/grading">) {
  const { t } = await getT();
  const ctx = await requirePage("grades.enter");
  requireModule(ctx, "grading");
  const sp = await searchParams;
  const [terms, streams, subjects, scope, cur] = await Promise.all([
    termsOf(ctx.school.id), streamsOf(ctx.school.id),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)),
    gradableScope(ctx), currentTerm(ctx.school.id),
  ]);
  const allowedStream = (id: string) => !scope || scope.departments.length > 0 || scope.pairs.some((p) => p.streamId === id);
  const allowedSubject = (id: string, dept: string) => !scope || scope.departments.includes(dept) || scope.pairs.some((p) => p.subjectId === id);
  const myStreams = streams.filter((x) => allowedStream(x.id));
  const termId = typeof sp.term === "string" ? sp.term : cur?.id ?? "";
  const streamId = typeof sp.stream === "string" ? sp.stream : scope?.pairs[0]?.streamId ?? "";
  const stream = streams.find((x) => x.id === streamId);
  const mySubjects = subjects.filter((x) => allowedSubject(x.id, x.department) && (!stream || x.stages.length === 0 || x.stages.includes(stream.stage)));
  const subjectId = typeof sp.subject === "string" ? sp.subject : scope?.pairs[0]?.subjectId ?? "";
  const term = terms.find((tv) => tv.id === termId);
  const subject = subjects.find((x) => x.id === subjectId);

  let sheet: React.ReactNode = <div className="card muted">{t("Choose a term, class and subject.")}</div>;
  if (stream?.curriculum === "lsc") {
    sheet = <div className="card text-sm">{stream.level}{" "}{t("follows the Lower Secondary Curriculum, so it isn't marked out of 100. Enter its scores on")}{" "}<Link className="text-brand-700 underline" href={`/gradebook?stream=${stream.id}&term=${termId}${subjectId ? `&subject=${subjectId}` : ""}`}>{t("Competency scores")}</Link>.</div>;
  } else if (term && stream && subject) {
    if (!(await canEnterGrades(ctx, stream.id, subject.id))) {
      sheet = <div className="card text-sm text-red-700">{t("You can only enter marks for your own classes and subjects.")}</div>;
    } else {
      const rows = await db
        .select({ st: s.students, a: s.assessments })
        .from(s.enrolments)
        .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
        .leftJoin(s.assessments, and(eq(s.assessments.studentId, s.students.id), eq(s.assessments.termId, term.id), eq(s.assessments.subjectId, subject.id)))
        .where(and(eq(s.enrolments.streamId, stream.id), eq(s.enrolments.yearId, term.yearId)))
        .orderBy(asc(s.students.lastName));
      const ids = { termId: term.id, streamId: stream.id, subjectId: subject.id };
      const [approver, tests] = await Promise.all([canApproveGrades(ctx, subject.id), testsOf(db, ctx.school.id, ids)]);
      const testMarks = await testMarksOf(db, tests.map((x) => x.id));
      const elsewhere = term.isActive && !tests.length ? await testsElsewhere(ctx, ids) : [];
      sheet = (
        <GradeSheet
          key={`${term.id}${stream.id}${subject.id}${tests.map((x) => x.id).join()}`}
          ids={ids}
          tests={tests}
          copyFrom={elsewhere.flatMap((x) => streams.filter((y) => y.id === x.streamId).map((y) => ({ id: y.id, label: streamLabel(y) })))}
          title={`${subject.name} · ${streamLabel(stream)} · ${term.name} ${term.year}`}
          readOnly={!term.isActive}
          approver={approver}
          settings={gradingFor(ctx.school.settings.grading, stream.levelId)}
          rows={rows.map(({ st, a }) => ({
            studentId: st.id, tests: Object.fromEntries(Object.entries(testMarks.get(st.id) ?? {}).map(([k, v]) => [k, String(v)])), name: `${st.lastName}, ${st.firstName}`, studentNo: st.studentNo,
            assessmentId: a?.id ?? null, coursework: a?.coursework == null ? "" : String(Number(a.coursework)), exam: a?.exam == null ? "" : String(Number(a.exam)),
            total: a?.total == null ? null : String(Number(a.total)), grade: a?.grade ?? null, status: a?.status ?? null,
          }))}
        />
      );
    }
  }

  const own = stream && stream.curriculum !== "lsc" ? scaleOf(ctx.school.settings.grading, stream.levelId) : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("Grading hub")}</h1>
        <p className="muted">
          {t("Coursework")}{" "}{ctx.school.settings.grading.courseworkWeight}{t("% · Exam")}{" "}{100 - ctx.school.settings.grading.courseworkWeight}{t("% · Pass mark")}{" "}{own?.passMark ?? ctx.school.settings.grading.passMark} ·
          {ctx.school.settings.grading.publishing === "auto" ? t(" Auto-publish") : t(" Publishing needs HOD or admin approval")}
          {own && <>{" · "}{fill(t("%s uses the grade scale %s"), stream!.level, own.name)}</>}
        </p>
      </div>
      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label">{t("Term")}</label>
          <select name="term" defaultValue={termId} className="input w-auto">
            {terms.map((tv) => <option key={tv.id} value={tv.id}>{tv.name} {tv.year}{tv.isActive ? "" : t(" (closed)")}</option>)}
          </select></div>
        <div><label className="label">{t("Class")}</label>
          <select name="stream" defaultValue={streamId} className="input w-auto">
            <option value="">{t("Choose…")}</option>
            {myStreams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}
          </select></div>
        <div><label className="label">{t("Subject")}</label>
          <select name="subject" defaultValue={subjectId} className="input w-auto">
            <option value="">{t("Choose…")}</option>
            {mySubjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select></div>
        <button className="btn-secondary">{t("Open sheet")}</button>
      </form>
      {sheet}
    </div>
  );
}
