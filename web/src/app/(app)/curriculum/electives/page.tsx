import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { ELECTIVE_GROUPS, electiveLevels, isExamYear, type ElectiveGroup } from "@/lib/curriculum";
import { activeYear, streamsOf } from "@/lib/queries";
import { QuickForm, type Field } from "@/components/quick-form";
import { saveElectives } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("S3 and S4 electives") };
}

export default async function ElectivesPage({ searchParams }: PageProps<"/curriculum/electives">) {
  const { t } = await getT();
  const ctx = await requirePage("students.view", "students.manage");
  const q = await searchParams;
  const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
  const [allStreams, subjects, year] = await Promise.all([
    streamsOf(ctx.school.id),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)),
    activeYear(ctx.school.id),
  ]);
  const oLevels = [...new Map(allStreams.filter((x) => x.stage === "lower_secondary").map((x) => [x.levelId, { id: x.levelId, sortOrder: x.sortOrder }])).values()];
  const upper = new Set(electiveLevels(oLevels).map((l) => l.id));
  const streams = allStreams.filter((x) => upper.has(x.levelId) && inCampus(x.campusId, limit));
  const stream = streams.find((x) => x.id === q.stream) ?? null;
  const electives = subjects.filter((x) => x.lscElectiveGroup && !x.lscCompulsoryUpper);
  const compulsory = subjects.filter((x) => x.lscCompulsoryUpper);
  const canEdit = ctx.perms.has("students.manage") && !ctx.readOnly;
  const isAdmin = ctx.perms.has("settings.manage");

  const learners = stream && year ? await db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName, no: s.students.studentNo })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.streamId, stream.id), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), isNull(s.students.deletedAt)))
    .orderBy(asc(s.students.lastName), asc(s.students.firstName)) : [];
  const picks = learners.length ? await db.select().from(s.studentElectives).where(inArray(s.studentElectives.studentId, learners.map((l) => l.id))) : [];
  const chosen = Map.groupBy(picks, (p) => p.studentId);
  const name = new Map(subjects.map((x) => [x.id, x.name]));
  const examYear = stream ? isExamYear(stream.levelId, oLevels) : false;

  const fields = (studentId: string, locked: boolean): Field[] => [
    ...electives.map((x): Field => ({
      name: `subject_${x.id}`, type: "checkbox",
      label: `${x.name} (${ELECTIVE_GROUPS[x.lscElectiveGroup as ElectiveGroup]})`,
      defaultValue: chosen.get(studentId)?.some((p) => p.subjectId === x.id) ? 1 : "",
    })),
    ...(locked ? [{ name: "reason", label: "Reason for the change", required: true, wide: true } satisfies Field] : []),
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm"><Link href="/curriculum" className="text-brand-700 underline">{t("Curriculum and subjects")}</Link></p>
        <h1 className="h1">{t("S3 and S4 electives")}</h1>
        <p className="muted">{t("Under the Lower Secondary Curriculum each learner takes the")}{" "}{compulsory.length || 7}{" "}{t("compulsory subjects plus 1 or 2 electives from S3, for 8 or 9 subjects at UNEB. The choice is fixed from S3: in S4 only an admin can change it, with a reason.")}</p>
      </div>

      {!electives.length && <p className="card text-sm">{t("No S3 and S4 elective subjects yet. Give subjects an elective group on")}{" "}<Link href="/curriculum" className="text-brand-700 underline">{t("Curriculum and subjects")}</Link>{t(" first.")}</p>}

      <form method="get" className="card flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="f-stream">{t("Class")}</label>
          <select id="f-stream" name="stream" className="input" defaultValue={stream?.id ?? ""}>
            <option value="">{t("Choose…")}</option>
            {streams.map((x) => <option key={x.id} value={x.id}>{x.level} {x.name}{x.campus ? ` (${x.campus})` : ""}</option>)}
          </select>
        </div>
        <button type="submit" className="btn">{t("Show learners")}</button>
      </form>
      {!streams.length && <p className="muted">{t("No S3 or S4 classes found.")}</p>}

      {stream && (
        <section className="card space-y-4">
          <h2 className="h2">{stream.level} {stream.name}{examYear && <span className="badge ml-2">{t("Exam year")}</span>}</h2>
          {!year && <p className="muted">{t("Set the current academic year to see learners.")}</p>}
          <div className="overflow-x-auto">
            <table className="table text-sm">
              <thead><tr><th>{t("Learner")}</th><th>{t("No.")}</th><th>{t("Electives")}</th><th>{t("Subjects in all")}</th></tr></thead>
              <tbody>{learners.map((l) => {
                const mine = chosen.get(l.id) ?? [];
                return (
                  <tr key={l.id}>
                    <td className="font-medium">{l.last}, {l.first}</td>
                    <td className="font-mono text-xs">{l.no}</td>
                    <td>{mine.length ? mine.map((p) => name.get(p.subjectId)).join(", ") : <span className="muted">{t("Not chosen")}</span>}</td>
                    <td>{mine.length ? compulsory.length + mine.length : "–"}</td>
                  </tr>
                );
              })}
              {year && !learners.length && <tr><td colSpan={4} className="py-6 text-center text-stone-500">{t("No learners in this class.")}</td></tr>}</tbody>
            </table>
          </div>
          {canEdit && electives.length > 0 && learners.map((l) => {
            const locked = examYear && (chosen.get(l.id)?.length ?? 0) > 0;
            if (locked && !isAdmin) return null;
            return (
              <details key={l.id} className="text-sm"><summary className="cursor-pointer">{t("Choose electives for")}{" "}{l.first} {l.last}{locked && t(" (admin change)")}</summary>
                <QuickForm action={saveElectives} reset={false} hidden={{ studentId: l.id }} cols={3} submit={t("Save electives")} fields={fields(l.id, locked)} />
              </details>
            );
          })}
          {canEdit && examYear && !isAdmin && <p className="muted text-xs">{t("S4 electives already chosen can only be changed by an admin.")}</p>}
        </section>
      )}
    </div>
  );
}
