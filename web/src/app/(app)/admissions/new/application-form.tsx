"use client";
import { ActionForm, FieldError, Submit, type FormState } from "@/components/action-form";
import { createApplication } from "../actions";

function F({ label, name, state, ...rest }: { label: string; name: string; state: FormState } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} className="input" {...rest} />
      <FieldError state={state} name={name} />
    </div>
  );
}

export function ApplicationForm({ levels }: { levels: { id: string; name: string }[] }) {
  return (
    <ActionForm action={createApplication} className="space-y-4">
      {(st) => (
        <>
          <section className="card">
            <h2 className="h2 mb-4">1. Student information</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <F state={st} label="First name" name="student.firstName" required />
              <F state={st} label="Last name" name="student.lastName" required />
              <div>
                <label className="label">Gender</label>
                <select name="student.gender" className="input"><option value="female">Female</option><option value="male">Male</option></select>
              </div>
              <F state={st} label="Date of birth" name="student.dateOfBirth" type="date" required />
              <F state={st} label="Nationality" name="student.nationality" defaultValue="Ugandan" required />
            </div>
          </section>
          <section className="card">
            <h2 className="h2 mb-4">2. Academic</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label">Class applied for</label>
                <select name="academic.levelId" className="input" required>
                  <option value="">Choose…</option>
                  {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <FieldError state={st} name="academic.levelId" />
              </div>
              <F state={st} label="Previous school" name="academic.previousSchool" />
              <F state={st} label="Last results (e.g. PLE aggregate)" name="academic.lastResults" />
            </div>
          </section>
          <section className="card">
            <h2 className="h2 mb-4">3. Parent or guardian</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <F state={st} label="Full name" name="guardian.name" required />
              <F state={st} label="Relationship" name="guardian.relationship" placeholder="Mother, Father, Aunt…" required />
              <F state={st} label="Mobile number" name="guardian.phone" placeholder="0772 123456" required />
              <F state={st} label="Email (optional)" name="guardian.email" type="email" />
            </div>
          </section>
          <section className="card">
            <h2 className="h2 mb-2">4. Documents received</h2>
            <p className="muted mb-3">Missing documents put the application in “Docs missing”. File upload comes with the storage module.</p>
            <div className="flex flex-wrap gap-6 text-sm">
              {[["birthCertificate", "Birth certificate"], ["reportCard", "Last report card"], ["photo", "Passport photo"]].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" name={`documents.${k}`} /> {l}</label>
              ))}
            </div>
          </section>
          <section className="card">
            <h2 className="h2 mb-4">5. Notes</h2>
            <textarea name="notes.notes" className="input min-h-20" placeholder="Anything the admissions team should know" />
          </section>
          <Submit>Submit application</Submit>
        </>
      )}
    </ActionForm>
  );
}
