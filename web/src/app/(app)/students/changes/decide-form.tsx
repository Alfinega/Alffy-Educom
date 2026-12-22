"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { decideProfileChange } from "./actions";

export function DecideForm({ id }: { id: string }) {
  return (
    <ActionForm action={decideProfileChange} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <div className="min-w-48 flex-1"><label className="label" htmlFor={`r-${id}`}>Reason, if turning down</label><input id={`r-${id}`} name="reason" className="input" /></div>
      <Submit name="decision" value="approved" className="btn">Approve and change</Submit>
      <Submit name="decision" value="rejected" className="btn-secondary">Turn down</Submit>
    </ActionForm>
  );
}
