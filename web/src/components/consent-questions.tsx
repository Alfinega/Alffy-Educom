import { consentName, type Answer, type ConsentField } from "@/lib/consent-rules";
import { fill } from "@/lib/i18n-dict";
import type { ConsentForm } from "@/lib/consents";

/* The consent questions (C-EDU-133), the same words on the enrolment form, Add user, the student's page and the parent portal.
   The lines arrive already translated, so this works in server and client components alike. */

export function ConsentSummary({ form }: { form: ConsentForm }) {
  return (
    <section className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-sm" data-testid="consent-summary">
      <h3 className="font-semibold">{form.title}</h3>
      <ul className="mt-1 list-disc space-y-1 ps-5">{form.lines.map((x) => <li key={x}>{x}</li>)}</ul>
      <p className="muted mt-2 text-xs">{form.policy ? <a className="underline" href={form.policy}>{form.words.policy}</a> : form.noPolicy}</p>
    </section>
  );
}

/**
 * Yes or no for each question, with nothing chosen beforehand. `blank` adds "Not answered yet" for staff, who may not have asked;
 * a parent has to choose. `recorded` shows what the school wrote down.
 */
export function ConsentPicks({ form, idPrefix, fields, blank, recorded, values, onPick }: {
  form: ConsentForm; idPrefix: string; fields?: readonly ConsentField[]; blank?: boolean; recorded?: Partial<Record<ConsentField, Answer>>;
  values?: Partial<Record<ConsentField, Answer>>; onPick?: (field: ConsentField, value: Answer) => void;
}) {
  const w = form.words, opts: [string, string, Answer][] = [["yes", w.yes, true], ["no", w.no, false], ...(blank ? [["", w.none, null] as [string, string, Answer]] : [])];
  return (
    <div className="space-y-3">
      {form.questions.filter((q) => !fields || fields.includes(q.field)).map((q) => (
        <fieldset key={q.field} className="rounded-lg border border-stone-200 p-3 text-sm" aria-describedby={`${idPrefix}-${q.field}-no`}>
          <legend className="px-1 font-semibold">{q.label}</legend>
          <p>{q.ask}</p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">{opts.map(([v, label, a]) => (
            <label key={v || "blank"} className="flex min-h-6 items-center gap-2">
              <input type="radio" name={onPick ? `${idPrefix}-${q.field}` : consentName(q.field)} value={v} required={!blank}
                {...(onPick ? { checked: (values?.[q.field] ?? null) === a, onChange: () => onPick(q.field, a) } : { defaultChecked: blank ? a === null : false })} />{label}
            </label>))}</div>
          <p id={`${idPrefix}-${q.field}-no`} className="muted mt-2 text-xs"><span className="font-medium">{w.ifNo}</span> {q.no}</p>
          {typeof recorded?.[q.field] === "boolean" && <p className="mt-1 text-xs text-amber-800">{fill(w.school, recorded[q.field] ? w.yes : w.no)}</p>}
        </fieldset>
      ))}
    </div>
  );
}
