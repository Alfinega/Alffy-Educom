"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { decideProfileChange } from "./actions";
import { useT } from "@/lib/i18n-client";

export function DecideForm({ id }: { id: string }) {
  const t = useT();
  return (
    <ActionForm action={decideProfileChange} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <div className="min-w-48 flex-1"><label className="label" htmlFor={`r-${id}`}>{t("Reason, if turning down")}</label><input id={`r-${id}`} name="reason" className="input" /></div>
      <Submit name="decision" value="approved" className="btn">{t("Approve and change")}</Submit>
      <Submit name="decision" value="rejected" className="btn-secondary">{t("Turn down")}</Submit>
    </ActionForm>
  );
}
