"use client";
import { useT } from "@/lib/i18n-client";
import { ActionForm, FieldError, Submit, type FormState } from "./action-form";

export type Field = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "email" | "tel" | "select" | "textarea" | "checkbox" | "month" | "datetime-local" | "time";
  options?: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
  defaultValue?: string | number;
  wide?: boolean;
};

/** A compact form for simple admin records: fields in a responsive grid, one submit button, inline errors. */
export function QuickForm({
  action, fields, submit = "Save", hidden = {}, title, reset = true, cols = 4, button = "btn",
}: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  fields: Field[];
  submit?: string;
  hidden?: Record<string, string>;
  title?: string;
  reset?: boolean;
  cols?: 1 | 2 | 3 | 4 | 6;
  button?: string;
}) {
  const t = useT();
  const grid = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4", 6: "sm:grid-cols-3 lg:grid-cols-6" }[cols];
  return (
    <ActionForm action={action} resetOnSuccess={reset} className={title ? "card space-y-3" : "space-y-2"}>
      {(st) => (<>
        {title && <h2 className="font-semibold">{title}</h2>}
        {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <div className={`grid gap-3 ${grid}`}>
          {fields.map((f) => (
            <div key={f.name} className={f.wide ? "sm:col-span-2" : ""}>
              {f.type === "checkbox" ? (
                <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name={f.name} defaultChecked={!!f.defaultValue} /> {f.label}</label>
              ) : (<>
                <label className="label" htmlFor={`qf-${f.name}`}>{f.label}</label>
                {f.type === "select" ? (
                  <select id={`qf-${f.name}`} name={f.name} className="input" required={f.required} defaultValue={f.defaultValue ?? ""}>
                    {!f.required && <option value="">—</option>}
                    {f.required && f.defaultValue == null && <option value="">{t("Choose…")}</option>}
                    {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : f.type === "textarea" ? (
                  <textarea id={`qf-${f.name}`} name={f.name} className="input min-h-20" required={f.required} placeholder={f.placeholder} defaultValue={f.defaultValue} />
                ) : (
                  <input id={`qf-${f.name}`} name={f.name} type={f.type ?? "text"} className="input" required={f.required} placeholder={f.placeholder} defaultValue={f.defaultValue} />
                )}
              </>)}
              <FieldError state={st} name={f.name} />
            </div>
          ))}
        </div>
        <Submit className={button}>{t(submit)}</Submit>
      </>)}
    </ActionForm>
  );
}

/** A single-button form, e.g. "Approve" on a table row. */
export function RowAction({ action, hidden, label, className = "btn-secondary btn-sm" }: {
  action: (s: FormState, fd: FormData) => Promise<FormState>; hidden: Record<string, string>; label: string; className?: string;
}) {
  return (
    <ActionForm action={action} className="inline-block">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Submit className={className}>{label}</Submit>
    </ActionForm>
  );
}
