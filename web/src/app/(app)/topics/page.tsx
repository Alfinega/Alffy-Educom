import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { listProgress, type SubjectProgress } from "@/lib/topic-progress";
import { ProgressBar } from "@/components/progress-bar";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Topic progress") };
}

/** Which topics each class has covered, for its teachers, students and parents (C-EDU-117). */
export default async function Topics({ searchParams }: PageProps<"/topics">) {
  const { t } = await getT();
  const ctx = await requirePage("grades.enter", "learning.study", "portal", "settings.manage");
  const { teaching, learners } = await listProgress(ctx);
  const staff = ctx.perms.has("grades.enter") || ctx.perms.has("settings.manage");
  const classes = [...new Map(teaching.map((r) => [r.classId, r.className]))];
  const want = (await searchParams).class;
  // With many classes on show, start on the first one rather than drawing them all.
  const chosen = classes.find(([id]) => id === want)?.[0] ?? (classes.length > 6 ? classes[0][0] : null);
  const shown = classes.filter(([id]) => !chosen || id === chosen);
  const line = (r: SubjectProgress) => (
    <li key={r.subjectId}><Link href={`/topics/${r.classId}/${r.subjectId}`} className="block rounded-lg px-2 py-2 text-sm hover:bg-stone-50">
      {r.topics ? <ProgressBar label={`${r.subject} · ${fill(t("%s of %s topics covered"), r.covered, r.topics)}`} percent={r.percent} /> : <span className="flex justify-between gap-2"><span>{r.subject}</span><span className="text-stone-500">{t("No topics loaded yet")}</span></span>}
    </Link></li>
  );
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Topic progress")}</h1><p className="muted">{staff ? t("Which topics each class has covered this school year. Open a subject to record what a lesson covered.") : t("The topics covered in class this school year, and the ones still to come.")}</p></div>

      {learners.map((l) => (
        <section key={l.studentId} className="card space-y-2"><h2 className="font-semibold">{l.name} <span className="font-normal text-stone-500">· {l.className}</span></h2>
          {l.subjects.length ? <ul>{l.subjects.map(line)}</ul> : <p className="text-sm text-stone-500">{t("The school hasn't loaded this class's topics yet. They show here once it has.")}</p>}
        </section>
      ))}

      {classes.length > 1 && (
        <form method="get" className="card flex flex-wrap items-end gap-3">
          <div><label className="label" htmlFor="class">{t("Class")}</label><select id="class" name="class" className="input" defaultValue={chosen ?? ""}>{classes.length <= 6 && <option value="">{t("All classes")}</option>}{classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></div>
          <button className="btn-secondary">{t("Show")}</button>
        </form>
      )}
      {shown.map(([id, name]) => <section key={id} className="card space-y-2"><h2 className="font-semibold">{name}</h2><ul>{teaching.filter((r) => r.classId === id).map(line)}</ul></section>)}

      {staff && !teaching.length && (
        <div className="card space-y-2 text-sm"><p>{t("Nothing to show yet. Topic progress follows the topics in your school's syllabus, and none are loaded for your classes.")}</p>
          <p><Link href="/curriculum/topics" className="font-medium text-brand-700 underline">{t("Load topics on Topics and competencies")}</Link></p></div>
      )}
      {!staff && !learners.length && <p className="card text-sm text-stone-500">{t("No class to show. This page follows a student's class for the current school year.")}</p>}
    </div>
  );
}
