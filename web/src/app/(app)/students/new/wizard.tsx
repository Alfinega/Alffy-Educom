"use client";
import { useActionState, useState } from "react";
import { z } from "zod";
import { enrolmentSchema, fieldErrors } from "@/lib/validation";
import { Notice, Submit } from "@/components/action-form";
import { ConsentPicks, ConsentSummary } from "@/components/consent-questions";
import { CONSENT_FIELDS, type Answer, type ConsentField } from "@/lib/consent-rules";
import type { ConsentForm } from "@/lib/consents";
import { enrolStudent } from "../actions";
import { useT } from "@/lib/i18n-client";

type Input = z.input<typeof enrolmentSchema>;
export type WizardData = Omit<Input, "consent" | "logistics"> & {
  consent: Record<ConsentField, Answer> & { givenBy: string };
  logistics: { transport: string; feePlan: string; scholarshipPct: number; paymentFrequency: string };
};

const STEPS = ["Basic info", "Admission", "Parents", "Health & history", "Logistics & finance", "Documents & consent"] as const;
const stepKeys = ["basic", "admission", "guardians", "health", "logistics", "consent"] as const;

export function EnrolmentWizard({ initial, streams, houses, consent }: { consent: ConsentForm; initial: WizardData; streams: { id: string; label: string }[]; houses: string[] }) {
  const t = useT();
  const [data, setData] = useState<WizardData>(initial);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, action, pending] = useActionState(enrolStudent, null);

  const set = <K extends keyof WizardData>(k: K, patch: Partial<WizardData[K]>) =>
    setData((d) => ({ ...d, [k]: Array.isArray(d[k]) ? patch : { ...(d[k] as object), ...patch } }));

  const next = () => {
    const key = stepKeys[step];
    const r = enrolmentSchema.shape[key].safeParse(data[key]);
    if (!r.success) {
      setErrors(Object.fromEntries(Object.entries(fieldErrors(r.error)).map(([k, v]) => [`${key}.${k}`.replace(/\._form$/, ""), v])));
      return;
    }
    setErrors({});
    setStep((x) => x + 1);
  };

  const err = (k: string) => (errors[k] || state?.fields?.[k]) && <p className="err">{errors[k] || state?.fields?.[k]}</p>;
  const text = (k: "basic" | "admission" | "health", f: string, label: string, type = "text", required = false) => (
    <div>
      <label className="label">{t(label)}{required && " *"}</label>
      <input type={type} className="input" value={String((data[k] as Record<string, unknown>)[f] ?? "")} onChange={(e) => set(k, { [f]: e.target.value } as never)} />
      {err(`${k}.${f}`)}
    </div>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <ol className="space-y-1">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button type="button" onClick={() => i < step && setStep(i)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${i === step ? "bg-brand-50 font-medium text-brand-700" : i < step ? "text-ink hover:bg-stone-100" : "text-stone-400"}`}>
              <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${i <= step ? "bg-brand-600 text-white" : "bg-stone-200"}`}>{i < step ? "✓" : i + 1}</span>
              {t(label)}
            </button>
          </li>
        ))}
      </ol>

      <div className="card">
        <h2 className="h2 mb-4">{t("Step")}{" "}{step + 1}: {t(STEPS[step])}</h2>

        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {text("basic", "firstName", "First name", "text", true)}
            {text("basic", "lastName", "Last name", "text", true)}
            {text("basic", "otherNames", "Other names")}
            <div>
              <label className="label">{t("Gender *")}</label>
              <select className="input" value={data.basic.gender} onChange={(e) => set("basic", { gender: e.target.value as "female" })}>
                <option value="female">{t("Female")}</option><option value="male">{t("Male")}</option>
              </select>
            </div>
            {text("basic", "dateOfBirth", "Date of birth", "date", true)}
            {text("basic", "nationality", "Nationality", "text", true)}
            {text("basic", "nationalId", "National ID / NIN (if any)")}
            {text("basic", "phone", "Student phone (optional)")}
            <p className="muted sm:col-span-2">{t("The student number is made on enrolment, and so is the admission number unless you give the existing one on the next step. Every student gets a login with a username and a starting password you can print. Photo upload arrives with the storage module.")}</p>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {text("admission", "admittedOn", "Admission date", "date", true)}
            <div>
              <label className="label">{t("Class and stream *")}</label>
              <select className="input" value={data.admission.streamId} onChange={(e) => set("admission", { streamId: e.target.value })}>
                <option value="">{t("Choose…")}</option>
                {streams.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
              {err("admission.streamId")}
            </div>
            <div>
              <label className="label">{t("House")}</label>
              <select className="input" value={data.admission.house ?? ""} onChange={(e) => set("admission", { house: e.target.value })}>
                <option value="">{t("None")}</option>
                {houses.map((h) => <option key={h}>{h}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{t("Student type *")}</label>
              <select className="input" value={data.admission.studentType} onChange={(e) => set("admission", { studentType: e.target.value as "day" })}>
                <option value="day">{t("Day")}</option><option value="boarding">{t("Boarding")}</option>
              </select>
            </div>
            {text("admission", "previousSchool", "Previous school")}
            {text("admission", "transferReason", "Reason for transfer")}
            <div className="rounded-lg bg-stone-50 p-3 sm:col-span-2">
              <p className="text-sm font-medium">{t("Already at this school before EDUCOM?")}</p>
              <p className="muted text-xs">{t("Keep their existing admission number and record when and in which class they first joined. Leave blank for a new student.")}</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {text("admission", "admissionNo", "Existing admission number")}
                {text("admission", "joinedOn", "First joined this school", "date")}
                {text("admission", "entryClass", "Class joined in (e.g. S1)")}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            {data.guardians.map((g, i) => {
              const upd = (patch: Partial<typeof g>) =>
                setData((d) => ({ ...d, guardians: d.guardians.map((x, j) => (j === i ? { ...x, ...patch } : patch.isPrimaryFeePayer ? { ...x, isPrimaryFeePayer: false } : x)) }));
              return (
                <div key={i} className="rounded-lg border border-stone-200 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-medium">{t("Guardian")}{" "}{i + 1}</span>
                    {data.guardians.length > 1 && (
                      <button type="button" className="text-xs text-red-600" onClick={() => setData((d) => ({ ...d, guardians: d.guardians.filter((_, j) => j !== i) }))}>{t("Remove")}</button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(["name", "relationship", "occupation", "phone", "email"] as const).map((f) => (
                      <div key={f}>
                        <label className="label capitalize">{f === "phone" ? t("Mobile number") : f}{["name", "relationship", "phone"].includes(f) && " *"}</label>
                        <input className="input" value={g[f] ?? ""} onChange={(e) => upd({ [f]: e.target.value })} placeholder={f === "phone" ? "0772 123456" : ""} />
                        {err(`guardians.${i}.${f}`)}
                      </div>
                    ))}
                    <label className="flex items-center gap-2 self-end text-sm">
                      <input type="radio" name="primary" checked={g.isPrimaryFeePayer} onChange={() => upd({ isPrimaryFeePayer: true })} />{" "}{t("Primary fee payer")}
                    </label>
                  </div>
                </div>
              );
            })}
            {err("guardians")}
            <button type="button" className="btn-secondary btn-sm"
              onClick={() => setData((d) => ({ ...d, guardians: [...d.guardians, { name: "", relationship: "", occupation: "", phone: "", email: "", isPrimaryFeePayer: false }] }))}>
              {t("Add another guardian")}
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {text("health", "bloodGroup", "Blood group")}
            {text("health", "allergies", "Allergies")}
            {text("health", "conditions", "Medical conditions")}
            {text("health", "doctorContact", "Doctor or clinic contact")}
            {text("health", "medicines", "Regular medicines")}
            {text("health", "immunisations", "Immunisations")}
            {text("health", "disability", "Disability")}
            {text("health", "specialNeeds", "Special learning needs")}
            {text("health", "clinic", "Usual clinic or hospital")}
            {text("health", "lastClass", "Last class completed")}
            {text("health", "lastAverage", "Last results or aggregate")}
            <p className="text-sm font-medium sm:col-span-2">{t("Past national results (optional)")}</p>
            {text("health", "pleIndex", "PLE index number")}
            {text("health", "pleYear", "PLE year")}
            {text("health", "pleAggregate", "PLE aggregate")}
            {text("health", "pleDivision", "PLE division")}
            {text("health", "uceIndex", "UCE index number (S5 entry)")}
            {text("health", "uceYear", "UCE year")}
            {text("health", "uceResult", "UCE result")}
            {text("health", "combination", "A-level combination")}
            <p className="muted text-xs sm:col-span-2">{t("Family details, home, religion and the rest of the biodata can be added from the student's page after enrolling.")}</p>
          </div>
        )}

        {step === 4 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {([
              ["transport", "Transport", [["none", "None"], ["school_bus", "School bus"], ["private", "Private"]]],
              ["feePlan", "Fee plan", [["standard", "Standard"], ["sibling", "Sibling discount"], ["staff_child", "Staff child"]]],
              ["paymentFrequency", "Payment frequency", [["termly", "Termly"], ["monthly", "Monthly"], ["annually", "Annually"]]],
            ] as const).map(([f, label, opts]) => (
              <div key={f}>
                <label className="label">{t(label)}</label>
                <select className="input" value={data.logistics[f]} onChange={(e) => set("logistics", { [f]: e.target.value })}>
                  {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            ))}
            <div>
              <label className="label">{t("Scholarship or bursary (%)")}</label>
              <input type="number" min={0} max={100} className="input" value={data.logistics.scholarshipPct} onChange={(e) => set("logistics", { scholarshipPct: Number(e.target.value) })} />
              {err("logistics.scholarshipPct")}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3 text-sm">
            <p className="muted">{t("Under the Uganda Data Protection and Privacy Act 2019, a child's data needs prior consent from a parent or guardian.")}</p>
            <ConsentSummary form={consent} />
            <p>{t("Read the summary and the questions to the parent, or use the form they signed. Write down only what they answered, and leave the rest.")}</p>
            <ConsentPicks form={consent} idPrefix="enrol" blank values={data.consent} onPick={(f, v) => set("consent", { [f]: v })} />
            {["enrolment", "dataPrivacy"].map((k) => <div key={k}>{err(`consent.${k}`)}</div>)}
            <div className="max-w-sm">
              <label className="label">{t("Answered by (parent or guardian)")}</label>
              <input className="input" value={data.consent.givenBy} onChange={(e) => set("consent", { givenBy: e.target.value })} />
              {err("consent.givenBy")}
            </div>
            {CONSENT_FIELDS.some((f) => data.consent[f] === null) && <p className="rounded border border-amber-300 bg-amber-50 p-2">{t("Some questions aren't answered yet. You can still enrol the student. The school sees a warning on their record until a parent answers, and a learner under 13 can't sign in without a yes to keeping records.")}</p>}
          </div>
        )}

        <div className="mt-6 flex justify-between border-t border-stone-100 pt-4">
          <button type="button" className="btn-secondary" disabled={step === 0} onClick={() => setStep((x) => x - 1)}>{t("Back")}</button>
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn" onClick={next}>{t("Continue")}</button>
          ) : (
            <form action={action} onSubmit={(e) => {
              const r = enrolmentSchema.safeParse(data);
              if (!r.success) { e.preventDefault(); setErrors(fieldErrors(r.error)); }
            }}>
              <input type="hidden" name="payload" value={JSON.stringify(data)} />
              <Submit pending={pending}>{t("Enrol student")}</Submit>
            </form>
          )}
        </div>
        <Notice state={state} />
        {Object.keys(errors).length > 0 && step === 5 && (
          <p className="err">{Object.values(errors)[0]}</p>
        )}
      </div>
    </div>
  );
}
