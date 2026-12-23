"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { answerSlip } from "./actions";
import { useT } from "@/lib/i18n-client";

export function AnswerForm({ slipId, studentId, childName, current }: { slipId: string; studentId: string; childName: string; current?: { answer: string; signedName: string; note: string | null } }) {
  const t = useT();
  const id = `${slipId}-${studentId}`;
  return (
    <ActionForm action={answerSlip} className="space-y-3">
      <input type="hidden" name="slipId" value={slipId} /><input type="hidden" name="studentId" value={studentId} />
      <fieldset className="flex flex-wrap gap-4 text-sm"><legend className="label">{t("May")}{" "}{childName}{" "}{t("take part?")}</legend>
        <label className="flex items-center gap-2"><input type="radio" name="answer" value="yes" defaultChecked={current?.answer === "yes"} />{" "}{t("Yes, I agree")}</label>
        <label className="flex items-center gap-2"><input type="radio" name="answer" value="no" defaultChecked={current?.answer === "no"} />{" "}{t("No")}</label>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor={`${id}-name`}>{t("Type your full name to sign")}</label><input id={`${id}-name`} name="signedName" defaultValue={current?.signedName ?? ""} className="input" autoComplete="name" /></div>
        <div><label className="label" htmlFor={`${id}-note`}>{t("Note (optional)")}</label><input id={`${id}-note`} name="note" defaultValue={current?.note ?? ""} className="input" placeholder={t("Allergies, pick-up, anything the school should know")} /></div>
      </div>
      <Submit>{current ? t("Change my answer") : t("Send my answer")}</Submit>
    </ActionForm>
  );
}
