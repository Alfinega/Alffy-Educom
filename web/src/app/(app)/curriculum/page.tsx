import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { campusLimit } from "@/lib/campus-rules";
import { CURRICULA, ELECTIVE_GROUPS, curriculumChoices, type Curriculum, type ElectiveGroup } from "@/lib/curriculum";
import { campusesOf, departmentsOf, levelsOf } from "@/lib/queries";
import { isOffered, OFFERED_STAGES, subjectOffered } from "@/lib/onboarding-plan";
import { QuickForm, RowAction, type Field } from "@/components/quick-form";
import { LevelCurriculumForm } from "./level-form";
import { addLscCatalogue, saveCentreNumbers, saveSubject, setLevelCurriculum, useLscForOLevel } from "./actions";
import { getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Curriculum and subjects") };
}

const STAGE_LABEL: Record<string, string> = { nursery: "Nursery", primary: "Primary", lower_secondary: "O-Level", upper_secondary: "A-Level", tertiary: "Tertiary", vocational: "Vocational" };
const STAGE_KEYS = OFFERED_STAGES;

export default async function CurriculumPage() {
  const { t } = await getT();
  const ctx = await requirePage("settings.manage");
  const canEdit = campusLimit(ctx.memberships, ctx.user.systemRole) === null;
  const [levels, subjects, campuses, departments, school] = await Promise.all([
    levelsOf(ctx.school.id),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)).then((r) => r.filter((x) => subjectOffered(x.stages))),
    campusesOf(ctx.school.id),
    departmentsOf(ctx.school.id),
    db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id), columns: { unebCentreNo: true } }),
  ]);
  const hasOLevel = levels.some((l) => l.stage === "lower_secondary");
  const deptOptions = departments.map((d) => ({ value: d.name, label: d.name }));
  const groupOptions = Object.entries(ELECTIVE_GROUPS).map(([value, label]) => ({ value, label }));
  const subjectFields = (x?: typeof subjects[number]): Field[] => [
    { name: "name", label: "Name", required: true, defaultValue: x?.name },
    { name: "code", label: "School code", required: true, defaultValue: x?.code },
    { name: "unebCode", label: "UNEB code", defaultValue: x?.unebCode ?? "" },
    { name: "department", label: "Department", required: true, defaultValue: x?.department, placeholder: "Sciences" },
    { name: "category", label: "Category", type: "select", required: true, defaultValue: x?.category ?? "core", options: [{ value: "core", label: "Core" }, { value: "elective", label: "Elective" }, { value: "extra", label: "Extra (not counted)" }] },
    { name: "lscElectiveGroup", label: "S3 and S4 elective group", type: "select", defaultValue: x?.lscElectiveGroup ?? "", options: groupOptions },
    { name: "lscCompulsoryLower", label: "Compulsory in S1 and S2", type: "checkbox", defaultValue: x?.lscCompulsoryLower ? 1 : "" },
    { name: "lscCompulsoryUpper", label: "Compulsory in S3 and S4", type: "checkbox", defaultValue: x?.lscCompulsoryUpper ? 1 : "" },
    ...STAGE_KEYS.map((k): Field => ({ name: `stage_${k}`, label: fill(t("Taught at %s"), t(STAGE_LABEL[k])), type: "checkbox", defaultValue: !x || x.stages.length === 0 || x.stages.includes(k) ? 1 : "" })),
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h1">{t("Curriculum and subjects")}</h1>
        <p className="muted">{t("Each class level follows a curriculum. O-Level (S1 to S4) can follow Uganda's competency-based Lower Secondary Curriculum: those classes are not ranked and show no GPA, pass mark or A to F grade. Topic scores on the 1 to 3 scale come with the next part of this work. A-Level stays marks-based for now.")}</p>
        {!canEdit && <p className="muted mt-1 text-sm">{t("Only a school-wide admin can change the curriculum and subjects.")}</p>}
      </div>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="h2">{t("Class levels")}</h2>
          {canEdit && hasOLevel && <RowAction action={useLscForOLevel} hidden={{}} label={t("Put S1 to S4 on the Lower Secondary Curriculum")} className="btn btn-sm" />}
        </div>
        <table className="table text-sm">
          <thead><tr><th>{t("Level")}</th><th>{t("Stage")}</th><th>{t("Curriculum")}</th></tr></thead>
          <tbody>{levels.map((l) => {
            const choices = curriculumChoices(l.stage);
            return (
              <tr key={l.id}>
                <td className="font-medium">{l.name}</td>
                <td>{STAGE_LABEL[l.stage] ? t(STAGE_LABEL[l.stage]) : l.stage}</td>
                <td>{canEdit && choices.length > 1 ? (
                  <LevelCurriculumForm action={setLevelCurriculum} levelId={l.id} value={l.curriculum} options={choices.map((c) => ({ value: c, label: t(CURRICULA[c].short) }))} />
                ) : t(CURRICULA[l.curriculum as Curriculum].short)}</td>
              </tr>
            );
          })}
          {!levels.length && <tr><td colSpan={3} className="py-6 text-center text-stone-500">{t("No class levels yet.")}</td></tr>}</tbody>
        </table>
      </section>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="h2">{t("Subjects")}</h2>
            <p className="muted text-sm">{t("NCDC's list: S1 and S2 take 11 compulsory subjects (including one Religious Education subject) and one elective; S3 and S4 take the 7 compulsory subjects and 1 or 2 electives. Edit the list to match later Ministry circulars.")}</p>
          </div>
          {canEdit && hasOLevel && <RowAction action={addLscCatalogue} hidden={{}} label={t("Add the NCDC lower secondary subjects")} className="btn btn-sm" />}
        </div>
        <div className="overflow-x-auto">
          <table className="table text-sm">
            <thead><tr><th>{t("Subject")}</th><th>{t("Code")}</th><th>{t("UNEB code")}</th><th>{t("Department")}</th><th>{t("Taught at")}</th><th>S1–S2</th><th>S3–S4</th></tr></thead>
            <tbody>{subjects.map((x) => (
              <tr key={x.id}>
                <td className="font-medium">{x.name}{x.category === "extra" && <span className="muted text-xs">{" "}{t("(not counted)")}</span>}</td>
                <td className="font-mono text-xs">{x.code}</td>
                <td className="font-mono text-xs">{x.unebCode ?? "–"}</td>
                <td>{x.department}</td>
                <td className="text-xs">{x.stages.length ? x.stages.filter(isOffered).map((k) => (STAGE_LABEL[k] ? t(STAGE_LABEL[k]) : k)).join(", ") : t("Every stage")}</td>
                <td>{x.lscCompulsoryLower ? t("Compulsory") : x.lscElectiveGroup === "religious" ? t("One of RE") : t("Elective")}</td>
                <td>{x.lscCompulsoryUpper ? t("Compulsory") : x.lscElectiveGroup ? ELECTIVE_GROUPS[x.lscElectiveGroup as ElectiveGroup] : "–"}</td>
              </tr>))}
            {!subjects.length && <tr><td colSpan={7} className="py-6 text-center text-stone-500">{t("No subjects yet.")}</td></tr>}</tbody>
          </table>
        </div>
        {canEdit && subjects.map((x) => (
          <details key={x.id} className="text-sm"><summary className="cursor-pointer">{t("Edit")}{" "}{x.name}</summary>
            <QuickForm action={saveSubject} reset={false} hidden={{ id: x.id }} cols={3} submit={t("Save subject")} fields={subjectFields(x)} />
          </details>))}
        {canEdit && <QuickForm action={saveSubject} title={t("Add a subject")} cols={3} submit={t("Add subject")} fields={subjectFields()} />}
        {canEdit && deptOptions.length > 0 && <p className="muted text-xs">{t("Departments in use:")}{" "}{deptOptions.map((d) => d.label).join(", ")}{t(". A new name becomes a department.")}</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">{t("UNEB centre numbers")}</h2>
        <p className="muted text-sm">{t("The school's examination centre number. Give a campus its own number only if it is a separate UNEB centre.")}</p>
        {canEdit ? (
          <QuickForm action={saveCentreNumbers} reset={false} cols={3} submit={t("Save centre numbers")} fields={[
            { name: "school", label: t("School centre number"), defaultValue: school?.unebCentreNo ?? "" },
            ...(campuses.length > 1 ? campuses.map((c): Field => ({ name: `campus_${c.id}`, label: `${c.name} (blank = school's)`, defaultValue: c.unebCentreNo ?? "" })) : []),
          ]} />
        ) : <p className="text-sm">{t("School centre number:")}{" "}<span className="font-mono">{school?.unebCentreNo ?? "–"}</span></p>}
      </section>
    </div>
  );
}
