"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { requestProfileChange } from "./actions";
import { useT } from "@/lib/i18n-client";

type Values = { name: string; phone: string; email: string; occupation: string; studentPhone: string; bloodGroup: string; allergies: string; conditions: string; doctorContact: string };

/** Fields start with what the school has; the parent changes only what is wrong (C-EDU-038). */
export function ChangeForm({ studentId, v }: { studentId: string; v: Values }) {
  const t = useT();
  const f = (name: string, label: string, value: string, type = "text") => (
    <div><label className="label" htmlFor={`${studentId}-${name}`}>{label}</label><input id={`${studentId}-${name}`} name={name} type={type} defaultValue={value} className="input" /></div>
  );
  return (
    <ActionForm action={requestProfileChange} className="space-y-3">
      <input type="hidden" name="studentId" value={studentId} />
      <div className="grid gap-3 sm:grid-cols-2">
        {f("guardianName", "Your name", v.name)}{f("guardianPhone", "Your phone", v.phone, "tel")}
        {f("guardianEmail", "Your email", v.email, "email")}{f("guardianOccupation", "Your occupation", v.occupation)}
        {f("studentPhone", "Child's phone", v.studentPhone, "tel")}{f("bloodGroup", "Blood group", v.bloodGroup)}
        {f("allergies", "Allergies", v.allergies)}{f("conditions", "Medical conditions", v.conditions)}
        {f("doctorContact", "Doctor's contact", v.doctorContact)}
      </div>
      <div><label className="label" htmlFor={`${studentId}-note`}>{t("Note to the school (optional)")}</label><textarea id={`${studentId}-note`} name="note" rows={2} className="input" /></div>
      <Submit>{t("Send to the school")}</Submit>
    </ActionForm>
  );
}
