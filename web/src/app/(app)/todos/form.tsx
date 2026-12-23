"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { saveTodo } from "./actions";
import { useT } from "@/lib/i18n-client";

type Opt = { value: string; label: string };
export type TodoValues = { id?: string; title: string; notes: string; dueOn: string | null; slotId: string | null; eventId: string | null };

export function TodoForm({ lessons, events, initial, compact }: { lessons: Opt[]; events: Opt[]; initial?: TodoValues; compact?: boolean }) {
  const t = useT();
  const v = initial ?? { title: "", notes: "", dueOn: null, slotId: null, eventId: null };
  const key = v.id ?? "new";
  return (
    <ActionForm action={saveTodo} resetOnSuccess={!v.id} className={compact ? "space-y-2" : "card space-y-3"}>
      {!compact && <h2 className="font-semibold">{t("Add a to-do")}</h2>}
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div><label className="label" htmlFor={`t-${key}`}>{t("What needs doing")}</label><input id={`t-${key}`} name="title" required maxLength={200} defaultValue={v.title} className="input" /></div>
        <div><label className="label" htmlFor={`d-${key}`}>{t("Due")}</label><input id={`d-${key}`} name="dueOn" type="date" defaultValue={v.dueOn ?? ""} className="input" /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor={`l-${key}`}>{t("On a lesson (shows in your timetable)")}</label>
          <select id={`l-${key}`} name="slotId" defaultValue={v.slotId ?? ""} className="input"><option value="">{t("None")}</option>{lessons.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        <div><label className="label" htmlFor={`e-${key}`}>{t("For an event (shows in the calendar)")}</label>
          <select id={`e-${key}`} name="eventId" defaultValue={v.eventId ?? ""} className="input"><option value="">{t("None")}</option>{events.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
      </div>
      <div><label className="label" htmlFor={`n-${key}`}>{t("Notes")}</label><textarea id={`n-${key}`} name="notes" rows={2} maxLength={2000} defaultValue={v.notes} className="input" /></div>
      <Submit>{v.id ? t("Save") : t("Add to-do")}</Submit>
    </ActionForm>
  );
}
