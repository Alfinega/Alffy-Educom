import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { idParam } from "@/lib/ids";
import { visibleStreamIds } from "@/lib/queries";
import { openId } from "@/lib/pii";
import { BIO_SECTIONS, canSee, LONG_MAX, FIELD_MAX, type BioField } from "@/lib/biodata-fields";
import { bioAccess, loadBio } from "@/lib/biodata";
import { ActionForm, Submit } from "@/components/action-form";
import { saveBiodata } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Edit biodata") };
}

async function Field({ f, value }: { f: BioField; value: string }) {
  const { t } = await getT();
  const id = `bio-${f.key}`;
  const opts = f.options && !f.options.includes(value) && value ? [value, ...f.options] : f.options;
  return (
    <div className={f.kind === "long" ? "sm:col-span-2" : ""}>
      <label className="label" htmlFor={id}>{t(f.label)}</label>
      {f.kind === "select" ? (
        <select id={id} name={f.key} defaultValue={value} className="input">
          <option value="">{t("Not recorded")}</option>
          {opts!.map((o) => <option key={o} value={o}>{t(o)}</option>)}
        </select>
      ) : f.kind === "long" ? (
        <textarea id={id} name={f.key} defaultValue={value} maxLength={LONG_MAX} rows={2} className="input" />
      ) : (
        <input id={id} name={f.key} defaultValue={value} maxLength={f.max ?? FIELD_MAX} inputMode={f.kind === "number" || f.kind === "year" ? "numeric" : undefined} className="input" placeholder={f.hint ?? ""} />
      )}
    </div>
  );
}

const input = (name: string, label: string, value: string | null | undefined, opts: { type?: string; required?: boolean; max?: number } = {}) => (
  <div>
    <label className="label" htmlFor={`core-${name}`}>{label}{opts.required && " *"}</label>
    <input id={`core-${name}`} name={name} type={opts.type ?? "text"} defaultValue={value ?? ""} required={opts.required} maxLength={opts.max ?? 120} className="input" />
  </div>
);

export default async function EditBiodata({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("students.manage");
  const id = idParam((await params).id);
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id)) });
  if (!st) notFound();
  const visible = await visibleStreamIds(ctx);
  if (visible) {
    const mine = await db.select({ streamId: s.enrolments.streamId }).from(s.enrolments).where(eq(s.enrolments.studentId, id));
    if (!mine.some((m) => visible.includes(m.streamId))) notFound();
  }
  const a = bioAccess(ctx.perms);
  const bio = loadBio(st, a);
  const hidden = BIO_SECTIONS.flatMap((x) => x.fields).filter((f) => !canSee(f.store, a)).length;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="h1">{t("Edit biodata")}</h1><p className="muted">{st.firstName} {st.lastName} · {st.admissionNo}</p></div>
        <Link href={`/students/${st.id}?tab=biodata`} className="btn-secondary btn-sm">{t("Back to the student")}</Link>
      </div>
      {hidden > 0 && <p className="rounded-lg bg-stone-100 px-4 py-2 text-sm">{hidden}{" "}{t("private or medical fields aren't shown because your role can't see them. Saving leaves them as they are.")}</p>}
      <ActionForm action={saveBiodata} className="space-y-6">
        <input type="hidden" name="id" value={st.id} />
        <section className="card space-y-3">
          <h2 className="h2">{t("Basic details")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {input("firstName", t("First name"), st.firstName, { required: true, max: 80 })}
            {input("lastName", t("Last name"), st.lastName, { required: true, max: 80 })}
            {input("otherNames", t("Other names"), st.otherNames, { max: 80 })}
            <div><label className="label" htmlFor="core-gender">{t("Gender *")}</label>
              <select id="core-gender" name="gender" defaultValue={st.gender} className="input"><option value="female">{t("Female")}</option><option value="male">{t("Male")}</option></select></div>
            {input("dateOfBirth", t("Date of birth"), st.dateOfBirth, { type: "date", required: true })}
            {input("nationality", t("Nationality"), st.nationality, { required: true, max: 60 })}
            {a.private && input("nationalId", t("National ID / NIN"), openId(st.nationalId), { max: 40 })}
            {input("phone", t("Student's phone"), st.phone, { max: 30 })}
            <div><label className="label" htmlFor="core-studentType">{t("Day or boarding *")}</label>
              <select id="core-studentType" name="studentType" defaultValue={st.studentType} className="input"><option value="day">{t("Day")}</option><option value="boarding">{t("Boarding")}</option></select></div>
            {input("house", t("House"), st.house, { max: 60 })}
          </div>
        </section>
        <section className="card space-y-3">
          <h2 className="h2">{t("Admission")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {input("admissionNo", t("Admission number"), st.admissionNo, { required: true, max: 40 })}
            {input("joinedOn", t("First joined this school"), st.joinedOn, { type: "date" })}
            {input("entryClass", t("Class joined in"), st.entryClass, { max: 40 })}
            {input("previousSchool", t("Previous school"), st.previousSchool)}
            {input("transferReason", t("Reason for transfer"), st.transferReason, { max: 300 })}
          </div>
          <p className="muted text-xs">{t("Changing the admission number doesn't change the student's username.")}</p>
        </section>
        {BIO_SECTIONS.map((sec) => {
          const fields = sec.fields.filter((f) => canSee(f.store, a));
          if (!fields.length) return null;
          return (
            <section key={sec.id} className="card space-y-3">
              <h2 className="h2">{t(sec.title)}</h2>
              {sec.note && <p className="muted text-xs">{t(sec.note)}</p>}
              <div className="grid gap-3 sm:grid-cols-3">{fields.map((f) => <Field key={f.key} f={f} value={bio[f.store][f.key] ?? ""} />)}</div>
            </section>
          );
        })}
        <Submit>{t("Save biodata")}</Submit>
      </ActionForm>
    </div>
  );
}
