"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { MAX_NOTE } from "@/lib/topic-progress-rules";
import { useT } from "@/lib/i18n-client";
import { record } from "./actions";

export function RecordForm({ classId, today, min, max, start, terms }: { classId: string; today: string; min: string; max: string; start: string; terms: { label: string; topics: { id: string; title: string }[] }[] }) {
  const t = useT();
  return (
    <ActionForm action={record} resetOnSuccess className="card space-y-3">
      <h2 className="font-semibold">{t("Record what a lesson covered")}</h2>
      <input type="hidden" name="classId" value={classId} />
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div><label className="label" htmlFor="topicId">{t("Topic")}</label><select id="topicId" name="topicId" className="input" required defaultValue={start}>{terms.map((x) => <optgroup key={x.label} label={x.label}>{x.topics.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</optgroup>)}</select></div>
        <div><label className="label" htmlFor="taughtOn">{t("Day of the lesson")}</label><input id="taughtOn" name="taughtOn" type="date" className="input" required min={min} max={max} defaultValue={today <= max ? today : max} /></div>
      </div>
      <div><label className="label" htmlFor="note">{t("What you covered (students and parents can read this)")}</label><textarea id="note" name="note" className="input min-h-20" maxLength={MAX_NOTE} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="finished" /> {t("The class has finished this topic")}</label>
      <Submit>{t("Record the lesson")}</Submit>
    </ActionForm>
  );
}
