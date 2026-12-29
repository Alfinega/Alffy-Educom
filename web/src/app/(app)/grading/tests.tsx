"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { MAX_TESTS, shares, type ClassTest } from "@/lib/class-tests";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";
import { copyClassTests, deleteClassTest, saveClassTest } from "./actions";

type Ids = { termId: string; streamId: string; subjectId: string };

/** The tests behind this sheet's coursework mark (C-EDU-122): add, change, remove, or set up like another class. */
export function TestsCard({ ids, tests, copyFrom, typed, unsaved, fixed, closed }: {
  ids: Ids; tests: ClassTest[]; copyFrom: { id: string; label: string }[]; typed: boolean; unsaved: boolean; fixed: boolean; closed: boolean;
}) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const share = shares(tests);
  const hidden = Object.entries(ids).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  const can = !fixed && !unsaved;
  return (
    <details className="card" open={tests.length > 0 || undefined}>
      <summary className="cursor-pointer font-medium">{t("Tests this term")}{tests.length > 0 && ` (${tests.length})`}</summary>
      <div className="mt-3 space-y-4 text-sm">
        <p className="muted">{t("Give several tests in a term and EDUCOM works out the coursework mark from them, by weight. A test a learner missed is left out, and a nought counts. The exam, totals and report cards work as before.")}</p>
        {tests.length > 0 && (
          <ul className="divide-y divide-stone-100">
            {tests.map((x) => (
              <li key={x.id} className="py-2">
                {editing === x.id && can ? (
                  <ActionForm action={saveClassTest} className="space-y-2">{hidden}<input type="hidden" name="testId" value={x.id} /><TestFields test={x} />
                    <div className="flex gap-2"><Submit>{t("Save test")}</Submit><button type="button" className="btn-secondary" onClick={() => setEditing(null)}>{t("Close")}</button></div></ActionForm>
                ) : removing === x.id && can ? (
                  <ActionForm action={deleteClassTest} className="space-y-2"><input type="hidden" name="testId" value={x.id} />
                    <p>{fill(t("Remove %s and every mark on it? This can't be undone."), x.name)}</p>
                    <div className="flex gap-2"><Submit className="btn bg-red-600 hover:bg-red-700">{t("Remove test")}</Submit><button type="button" className="btn-secondary" onClick={() => setRemoving(null)}>{t("Cancel")}</button></div></ActionForm>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <div><span className="font-medium">{x.name}</span> <span className="text-stone-500">{fill(t("out of %s, counts for %s% of coursework"), x.maxMark, share.get(x.id) ?? 0)}{x.takenOn ? ` · ${x.takenOn}` : ""}</span></div>
                    {can && <div className="flex gap-3"><button type="button" className="text-brand-700 underline" onClick={() => { setEditing(x.id); setRemoving(null); }}>{t("Edit")}</button><button type="button" className="text-red-700 underline" onClick={() => { setRemoving(x.id); setEditing(null); }}>{t("Remove")}</button></div>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {fixed && !closed && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{t("Marks on this sheet are already submitted or published, so its tests can't change.")}</p>}
        {!fixed && unsaved && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{t("Save the marks below first, then add or change a test.")}</p>}
        {can && tests.length < MAX_TESTS && (
          <ActionForm action={saveClassTest} className="space-y-2 border-t border-stone-100 pt-3" resetOnSuccess>
            {hidden}
            <h3 className="font-medium">{t("Add a test")}</h3>
            {!tests.length && typed && <p className="muted">{t("The coursework already typed is kept as a test of its own, called Coursework so far. Change its weight or remove it later.")}</p>}
            <TestFields />
            <Submit className="btn-secondary">{t("Add test")}</Submit>
          </ActionForm>
        )}
        {can && !tests.length && copyFrom.length > 0 && (
          <ActionForm action={copyClassTests} className="border-t border-stone-100 pt-3">
            {hidden}
            <div className="flex flex-wrap items-end gap-3">
              <div><label className="label" htmlFor="copy-from">{t("Or use the same tests as")}</label>
                <select id="copy-from" name="fromStreamId" className="input w-auto">{copyFrom.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
              <Submit className="btn-secondary">{t("Copy tests")}</Submit>
            </div>
          </ActionForm>
        )}
      </div>
    </details>
  );
}

function TestFields({ test }: { test?: ClassTest }) {
  const t = useT();
  const id = test?.id ?? "new";
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-40 flex-1"><label className="label" htmlFor={`n-${id}`}>{t("Name")}</label><input id={`n-${id}`} name="name" required maxLength={40} defaultValue={test?.name} placeholder={t("For example: Test 1")} className="input" /></div>
      <div><label className="label" htmlFor={`m-${id}`}>{t("Marked out of")}</label><input id={`m-${id}`} name="maxMark" type="number" required min={1} max={1000} step={1} defaultValue={test?.maxMark ?? 100} className="input w-28" /></div>
      <div><label className="label" htmlFor={`w-${id}`}>{t("Weight")}</label><input id={`w-${id}`} name="weight" type="number" required min={1} max={100} step={1} defaultValue={test?.weight ?? 10} className="input w-24" title={t("A test with weight 20 counts twice as much as one with weight 10.")} /></div>
      <div><label className="label" htmlFor={`d-${id}`}>{t("Date (optional)")}</label><input id={`d-${id}`} name="takenOn" type="date" defaultValue={test?.takenOn ?? ""} className="input" /></div>
    </div>
  );
}
