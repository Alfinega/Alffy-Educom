import type { Metadata } from "next";
import { lscLabel } from "@/lib/i18n-format";
import Link from "next/link";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { upperLevelIds } from "@/lib/gradebook";
import { descriptorFor } from "@/lib/lsc-scores";
import { subjectOffered } from "@/lib/onboarding-plan";
import { activeYear, streamLabel, streamsOf, termsOf } from "@/lib/queries";
import { gradableScope } from "@/lib/scope";
import { QuickForm, RowAction, type Field } from "@/components/quick-form";
import { removeProject, saveProject } from "../actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Project work") };
}

export default async function Projects({ searchParams }: PageProps<"/gradebook/projects">) {
  const { t } = await getT();
  const ctx = await requirePage("grades.enter");
  const sp = await searchParams;
  const [allStreams, scope, year, allTerms, subjects, upper] = await Promise.all([
    streamsOf(ctx.school.id), gradableScope(ctx), activeYear(ctx.school.id), termsOf(ctx.school.id),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)),
    upperLevelIds(ctx.school.id),
  ]);
  const streams = allStreams.filter((x) => x.curriculum === "lsc" && (!scope || scope.departments.length > 0 || scope.pairs.some((p) => p.streamId === x.id)));
  const stream = streams.find((x) => x.id === sp.stream);
  const terms = allTerms.filter((t) => t.yearId === year?.id).sort((a, b) => a.number - b.number);
  const learners = stream && year ? await db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName, no: s.students.studentNo })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.streamId, stream.id), eq(s.enrolments.yearId, year.id), isNull(s.students.deletedAt)))
    .orderBy(asc(s.students.lastName), asc(s.students.firstName)) : [];
  const projects = learners.length ? await db.select().from(s.learnerProjects).where(inArray(s.learnerProjects.studentId, learners.map((l) => l.id))).orderBy(asc(s.learnerProjects.createdAt)) : [];
  const byLearner = Map.groupBy(projects, (p) => p.studentId);
  const termName = new Map(allTerms.map((t) => [t.id, `${t.name} ${t.year}`]));
  const subjectName = new Map(subjects.map((x) => [x.id, x.name]));
  const isUpper = !!stream && upper.has(stream.levelId);
  const canEdit = !ctx.readOnly && !!year?.isActive;
  const n = (v: string | null) => (v == null ? "–" : Number(v).toFixed(1));

  const fields = (p?: (typeof projects)[number]): Field[] => [
    { name: "title", label: "Project title", required: true, wide: true, defaultValue: p?.title },
    { name: "termId", label: "Term", type: "select", required: true, defaultValue: p?.termId ?? terms[0]?.id, options: terms.map((t) => ({ value: t.id, label: t.name })) },
    { name: "subjectId", label: "Subject (optional)", type: "select", defaultValue: p?.subjectId ?? "", options: subjects.filter((x) => subjectOffered(x.stages)).map((x) => ({ value: x.id, label: x.name })) },
    { name: "implementation", label: "Implementation (0–3)", placeholder: "e.g. 2.4", defaultValue: p?.implementation == null ? "" : Number(p.implementation) },
    { name: "reporting", label: "Reporting (0–3)", placeholder: "e.g. 2.4", defaultValue: p?.reporting == null ? "" : Number(p.reporting) },
    { name: "dissemination", label: "Dissemination (0–3)", placeholder: "e.g. 2.4", defaultValue: p?.dissemination == null ? "" : Number(p.dissemination) },
    ...(isUpper ? [{ name: "forUneb", label: "This is the project sent to UNEB", type: "checkbox", defaultValue: p?.forUneb ? 1 : "" } satisfies Field] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm"><Link href="/gradebook" className="text-brand-700 underline">{t("Competency scores")}</Link></p>
        <h1 className="h1">{t("Project work")}</h1>
        <p className="muted">{t("Every learner on the Lower Secondary Curriculum does projects. Score implementation, reporting and dissemination from 0 to 3; the project's score is their average. In S3 or S4 mark one project per learner as the one sent to UNEB: UNEB does not grade a candidate without a project score.")}</p>
      </div>
      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="p-stream">{t("Class")}</label>
          <select id="p-stream" name="stream" defaultValue={stream?.id ?? ""} className="input w-auto">
            <option value="">{t("Choose…")}</option>
            {streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}
          </select></div>
        <button className="btn">{t("Show learners")}</button>
      </form>
      {!year && <p className="muted">{t("Set the current academic year first.")}</p>}
      {stream && (
        <section className="card space-y-4">
          <h2 className="h2">{streamLabel(stream)}</h2>
          <div className="overflow-x-auto">
            <table className="table text-sm">
              <thead><tr><th>{t("Learner")}</th><th>{t("Project")}</th><th>{t("Term")}</th><th>{t("Subject")}</th><th>{t("Impl.")}</th><th>{t("Rep.")}</th><th>{t("Diss.")}</th><th>{t("Score")}</th>{isUpper && <th>UNEB</th>}<th /></tr></thead>
              <tbody>{learners.flatMap((l) => {
                const mine = byLearner.get(l.id) ?? [];
                if (!mine.length) return [<tr key={l.id}><td className="font-medium">{l.last}, {l.first}</td><td colSpan={isUpper ? 9 : 8} className="muted">{t("No project yet")}{isUpper ? t(" (UNEB needs one)") : ""}</td></tr>];
                return mine.map((p, i) => (
                  <tr key={p.id} data-testid="project-row">
                    <td className="font-medium">{i === 0 ? `${l.last}, ${l.first}` : ""}</td>
                    <td>{p.title}</td><td className="text-xs">{termName.get(p.termId)}</td><td className="text-xs">{p.subjectId ? subjectName.get(p.subjectId) : "–"}</td>
                    <td>{n(p.implementation)}</td><td>{n(p.reporting)}</td><td>{n(p.dissemination)}</td>
                    <td className="font-medium">{n(p.score)} <span className="muted text-xs">{lscLabel(t, descriptorFor(p.score == null ? null : Number(p.score))?.label)}</span></td>
                    {isUpper && <td>{p.forUneb ? <span className="badge">UNEB</span> : ""}</td>}
                    <td>{canEdit && <RowAction action={removeProject} hidden={{ id: p.id }} label={t("Remove")} />}</td>
                  </tr>
                ));
              })}
              {!learners.length && <tr><td colSpan={10} className="py-6 text-center text-stone-500">{t("No learners in this class.")}</td></tr>}</tbody>
            </table>
          </div>
          {canEdit && learners.map((l) => (
            <details key={l.id} className="text-sm"><summary className="cursor-pointer">{t("Projects for")}{" "}{l.first} {l.last}</summary>
              <div className="space-y-4 pt-2">
                {(byLearner.get(l.id) ?? []).map((p) => (
                  <QuickForm key={p.id} action={saveProject} reset={false} hidden={{ id: p.id, studentId: l.id }} cols={3} submit={fill(t("Save \"%s\""), p.title)} fields={fields(p)} />
                ))}
                <QuickForm action={saveProject} hidden={{ studentId: l.id }} cols={3} submit={t("Add project")} fields={fields()} />
              </div>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
