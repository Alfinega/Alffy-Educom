"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { MAX_BODY, type HelpKind } from "@/lib/question-rules";
import { useT } from "@/lib/i18n-client";
import { ask, closeIt, planSession, reply } from "./actions";

export function AskForm({ teachers, feedback, start }: { teachers: { value: string; label: string }[]; feedback: boolean; start: HelpKind }) {
  const t = useT();
  const [kind, setKind] = useState<HelpKind>(start);
  const toSchool = kind === "feedback";
  return (
    <ActionForm action={ask} className="card space-y-4">
      <div><label className="label" htmlFor="kind">{t("What would you like to do?")}</label>
        <select id="kind" name="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as HelpKind)}>
          {teachers.length > 0 && <><option value="question">{t("Ask a teacher a question")}</option><option value="session">{t("Ask a teacher for a session")}</option></>}
          {feedback && <option value="feedback">{t("Give the school feedback, or report a problem")}</option>}
        </select></div>
      {!toSchool && <div><label className="label" htmlFor="teacher">{t("Teacher")}</label><select id="teacher" name="teacher" className="input" required defaultValue=""><option value="" disabled>{t("Choose…")}</option>{teachers.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>}
      <div><label className="label" htmlFor="title">{t("In a few words")}</label><input id="title" name="title" className="input" required minLength={3} maxLength={120} /></div>
      <div><label className="label" htmlFor="body">{kind === "session" ? t("What you need help with, and when you are free") : t("Your message")}</label><textarea id="body" name="body" className="input min-h-32" required maxLength={MAX_BODY} /></div>
      <p className="muted text-xs">{toSchool ? t("Your school's admins read this, with your name.") : t("Your teacher reads this. The school's admins and safeguarding lead can read it too.")}</p>
      <Submit>{t("Send")}</Submit>
    </ActionForm>
  );
}

export function ReplyForm({ id }: { id: string }) {
  const t = useT();
  return (
    <ActionForm action={reply} resetOnSuccess className="card space-y-3">
      <input type="hidden" name="id" value={id} />
      <div><label className="label" htmlFor="body">{t("Your message")}</label><textarea id="body" name="body" className="input min-h-24" required maxLength={MAX_BODY} /></div>
      <Submit>{t("Send")}</Submit>
    </ActionForm>
  );
}

export function SessionForm({ id, day, time, place, today }: { id: string; day: string; time: string; place: string; today: string }) {
  const t = useT();
  return (
    <ActionForm action={planSession} className="card grid items-end gap-3 sm:grid-cols-[1fr_1fr_2fr_auto]">
      <input type="hidden" name="id" value={id} />
      <div><label className="label" htmlFor="day">{t("Day")}</label><input id="day" name="day" type="date" min={today} className="input" required defaultValue={day} /></div>
      <div><label className="label" htmlFor="time">{t("Time")}</label><input id="time" name="time" type="time" className="input" required defaultValue={time} /></div>
      <div><label className="label" htmlFor="place">{t("Where")}</label><input id="place" name="place" className="input" required maxLength={120} defaultValue={place} placeholder={t("The library, or an online class")} /></div>
      <Submit className="btn-secondary">{day ? t("Change the time") : t("Set the time")}</Submit>
    </ActionForm>
  );
}

export function CloseForm({ id }: { id: string }) {
  const t = useT();
  return <ActionForm action={closeIt}><input type="hidden" name="id" value={id} /><Submit className="btn-secondary btn-sm">{t("It's settled, close it")}</Submit></ActionForm>;
}
