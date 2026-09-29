// New enrolment wizard — 6 steps per spec §4.3, client-driven, POSTs to
// /api/enrolments (DRAFT) then PATCHes consents. Staff may attach a class;
// students enrol themselves.
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Meta = {
  classes: { id: string; name: string; section: string | null }[];
  academicYears: { id: string; name: string; isCurrent: boolean }[];
};

const STEPS = [
  "Basic info",
  "Admission",
  "Parents",
  "Health & academic",
  "Logistics & finance",
  "Documents & consent",
];

export default function NewEnrolmentWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [meta, setMeta] = useState<Meta>({ classes: [], academicYears: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    classId: "",
    academicYearId: "",
    previousSchool: "",
    admissionType: "new",
    guardianName: "",
    guardianRelationship: "mother",
    guardianPhone: "",
    guardianEmail: "",
    primaryFeePayer: true,
    health: "",
    logistics: "",
    consentEnrolment: false,
    consentPrivacy: false,
    consentMedia: false,
  });

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j) setMeta({ classes: j.classes ?? [], academicYears: j.academicYears ?? [] });
      })
      .catch(() => null);
  }, []);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/enrolments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          classId: form.classId || null,
          academicYearId: form.academicYearId || null,
          previousSchool: form.previousSchool || null,
          admissionType: form.admissionType,
          health: form.health ? { notes: form.health } : undefined,
          logistics: form.logistics ? { notes: form.logistics } : undefined,
        }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error ?? "Could not open the DRAFT");
      const id = j.item.id as string;
      // Consents + guardian link in one PATCH.
      const patch = await fetch(`/api/enrolments/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          consentEnrolment: form.consentEnrolment,
          consentPrivacy: form.consentPrivacy,
          consentMedia: form.consentMedia,
          guardians: form.guardianName
            ? [
                {
                  name: form.guardianName,
                  relationship: form.guardianRelationship,
                  phone: form.guardianPhone || undefined,
                  email: form.guardianEmail || undefined,
                  isPrimaryFeePayer: form.primaryFeePayer,
                },
              ]
            : [],
        }),
      });
      const pj = await patch.json().catch(() => null);
      if (!patch.ok) throw new Error(pj?.error ?? "DRAFT opened but consents failed");
      router.push(`/dashboard/enrolments/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  const input =
    "w-full rounded-xl bg-white/5 px-3 py-2 text-sm text-zinc-100 ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-violet-500/60";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="text-xs font-semibold tracking-widest text-violet-300 uppercase">
          Enrolment wizard · step {step + 1} of {STEPS.length}
        </p>
        <h1 className="mt-1 text-2xl font-bold text-zinc-50">{STEPS[step]}</h1>
        <div className="mt-3 flex gap-1.5">
          {STEPS.map((s, i) => (
            <button
              key={s}
              onClick={() => setStep(i)}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-violet-500" : "bg-white/10"}`}
              aria-label={s}
            />
          ))}
        </div>
      </div>

      {step === 0 && (
        <section className="space-y-3 rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <p className="text-sm text-zinc-400">
            Step 1 captures the admission link. The Student ID is auto-generated
            on save (EDU-year-XXXXXX).
          </p>
          <label className="block text-sm">
            <span className="mb-1 block text-zinc-300">Class</span>
            <select value={form.classId} onChange={(e) => set("classId", e.target.value)} className={input}>
              <option value="">No class yet</option>
              {meta.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.section ? ` ${c.section}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-zinc-300">Academic year</span>
            <select
              value={form.academicYearId}
              onChange={(e) => set("academicYearId", e.target.value)}
              className={input}
            >
              <option value="">No year yet</option>
              {meta.academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                  {y.isCurrent ? " (current)" : ""}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}

      {step === 1 && (
        <section className="space-y-3 rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <label className="block text-sm">
            <span className="mb-1 block text-zinc-300">Admission type</span>
            <select value={form.admissionType} onChange={(e) => set("admissionType", e.target.value)} className={input}>
              <option value="new">New admission</option>
              <option value="transfer">Transfer</option>
              <option value="returning">Returning</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-zinc-300">Previous school</span>
            <input
              value={form.previousSchool}
              onChange={(e) => set("previousSchool", e.target.value)}
              placeholder="If transfer"
              className={input}
            />
          </label>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-3 rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <label className="block text-sm">
            <span className="mb-1 block text-zinc-300">Guardian name</span>
            <input value={form.guardianName} onChange={(e) => set("guardianName", e.target.value)} className={input} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="mb-1 block text-zinc-300">Relationship</span>
              <select
                value={form.guardianRelationship}
                onChange={(e) => set("guardianRelationship", e.target.value)}
                className={input}
              >
                <option value="mother">Mother</option>
                <option value="father">Father</option>
                <option value="guardian">Guardian</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="flex items-end gap-2 pb-2 text-sm text-zinc-300">
              <input
                type="checkbox"
                checked={form.primaryFeePayer}
                onChange={(e) => set("primaryFeePayer", e.target.checked)}
              />
              Primary fee payer
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              value={form.guardianPhone}
              onChange={(e) => set("guardianPhone", e.target.value)}
              placeholder="Phone"
              className={input}
            />
            <input
              value={form.guardianEmail}
              onChange={(e) => set("guardianEmail", e.target.value)}
              placeholder="Email"
              className={input}
            />
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="space-y-3 rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <label className="block text-sm">
            <span className="mb-1 block text-zinc-300">Health & academic notes</span>
            <textarea
              value={form.health}
              onChange={(e) => set("health", e.target.value)}
              rows={4}
              placeholder="Allergies, conditions, prior attainment…"
              className={input}
            />
          </label>
        </section>
      )}

      {step === 4 && (
        <section className="space-y-3 rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <label className="block text-sm">
            <span className="mb-1 block text-zinc-300">Logistics & finance notes</span>
            <textarea
              value={form.logistics}
              onChange={(e) => set("logistics", e.target.value)}
              rows={4}
              placeholder="Transport, boarding, fee plan, scholarship…"
              className={input}
            />
          </label>
        </section>
      )}

      {step === 5 && (
        <section className="space-y-3 rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          {(
            [
              ["consentEnrolment", "Enrolment consent — I agree to enrol under school policies"],
              ["consentPrivacy", "Data privacy consent — I agree to lawful processing of this data"],
              ["consentMedia", "Media consent — I agree to the school media policy"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-start gap-3 text-sm text-zinc-200">
              <input
                type="checkbox"
                checked={form[k]}
                onChange={(e) => set(k, e.target.checked)}
                className="mt-1"
              />
              {label}
            </label>
          ))}
          <p className="text-xs text-zinc-500">
            All three consents are required to move DRAFT → CONSENT_GIVEN.
          </p>
        </section>
      )}

      {error ? <p className="text-sm text-red-400">{error}</p> : null}

      <div className="flex justify-between">
        <button
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          className="rounded-xl bg-white/5 px-4 py-2 text-sm text-zinc-300 disabled:opacity-40"
        >
          Back
        </button>
        {step < STEPS.length - 1 ? (
          <button
            onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
            className="rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-zinc-100"
          >
            Continue
          </button>
        ) : (
          <button
            disabled={saving}
            onClick={submit}
            className="rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "Open DRAFT"}
          </button>
        )}
      </div>
    </div>
  );
}
