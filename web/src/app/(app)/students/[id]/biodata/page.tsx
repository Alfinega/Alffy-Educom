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

export const metadata: Metadata = { title: "Edit biodata" };

function Field({ f, value }: { f: BioField; value: string }) {
  const id = `bio-${f.key}`;
  const opts = f.options && !f.options.includes(value) && value ? [value, ...f.options] : f.options;
  return (
    <div className={f.kind === "long" ? "sm:col-span-2" : ""}>
      <label className="label" htmlFor={id}>{f.label}</label>
      {f.kind === "select" ? (
        <select id={id} name={f.key} defaultValue={value} className="input">
          <option value="">Not recorded</option>
          {opts!.map((o) => <option key={o}>{o}</option>)}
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
        <div><h1 className="h1">Edit biodata</h1><p className="muted">{st.firstName} {st.lastName} · {st.admissionNo}</p></div>
        <Link href={`/students/${st.id}?tab=biodata`} className="btn-secondary btn-sm">Back to the student</Link>
      </div>
      {hidden > 0 && <p className="rounded-lg bg-stone-100 px-4 py-2 text-sm">{hidden} private or medical fields aren&apos;t shown because your role can&apos;t see them. Saving leaves them as they are.</p>}
      <ActionForm action={saveBiodata} className="space-y-6">
        <input type="hidden" name="id" value={st.id} />
        <section className="card space-y-3">
          <h2 className="h2">Basic details</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {input("firstName", "First name", st.firstName, { required: true, max: 80 })}
            {input("lastName", "Last name", st.lastName, { required: true, max: 80 })}
            {input("otherNames", "Other names", st.otherNames, { max: 80 })}
            <div><label className="label" htmlFor="core-gender">Gender *</label>
              <select id="core-gender" name="gender" defaultValue={st.gender} className="input"><option value="female">Female</option><option value="male">Male</option></select></div>
            {input("dateOfBirth", "Date of birth", st.dateOfBirth, { type: "date", required: true })}
            {input("nationality", "Nationality", st.nationality, { required: true, max: 60 })}
            {a.private && input("nationalId", "National ID / NIN", openId(st.nationalId), { max: 40 })}
            {input("phone", "Student's phone", st.phone, { max: 30 })}
            <div><label className="label" htmlFor="core-studentType">Day or boarding *</label>
              <select id="core-studentType" name="studentType" defaultValue={st.studentType} className="input"><option value="day">Day</option><option value="boarding">Boarding</option></select></div>
            {input("house", "House", st.house, { max: 60 })}
          </div>
        </section>
        <section className="card space-y-3">
          <h2 className="h2">Admission</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {input("admissionNo", "Admission number", st.admissionNo, { required: true, max: 40 })}
            {input("joinedOn", "First joined this school", st.joinedOn, { type: "date" })}
            {input("entryClass", "Class joined in", st.entryClass, { max: 40 })}
            {input("previousSchool", "Previous school", st.previousSchool)}
            {input("transferReason", "Reason for transfer", st.transferReason, { max: 300 })}
          </div>
          <p className="muted text-xs">Changing the admission number doesn&apos;t change the student&apos;s username.</p>
        </section>
        {BIO_SECTIONS.map((sec) => {
          const fields = sec.fields.filter((f) => canSee(f.store, a));
          if (!fields.length) return null;
          return (
            <section key={sec.id} className="card space-y-3">
              <h2 className="h2">{sec.title}</h2>
              {sec.note && <p className="muted text-xs">{sec.note}</p>}
              <div className="grid gap-3 sm:grid-cols-3">{fields.map((f) => <Field key={f.key} f={f} value={bio[f.store][f.key] ?? ""} />)}</div>
            </section>
          );
        })}
        <Submit>Save biodata</Submit>
      </ActionForm>
    </div>
  );
}
