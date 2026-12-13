"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { updateApplicationStatus } from "./actions";

const NEXT = ["under_review", "docs_missing", "interview_set", "interview_done", "payment_pending", "rejected"] as const;

export function StatusForm({ id, status }: { id: string; status: string }) {
  const [value, setValue] = useState(status === "enrolled" ? "" : status);
  return (
    <ActionForm action={updateApplicationStatus} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <select name="status" value={value} onChange={(e) => setValue(e.target.value)} className="input w-auto py-1 text-xs">
        {status === "applied" && <option value="applied">Applied</option>}
        {NEXT.map((x) => <option key={x} value={x}>{x.replace(/_/g, " ")}</option>)}
      </select>
      {value === "interview_set" && <input type="datetime-local" name="interviewAt" className="input w-auto py-1 text-xs" required />}
      {value === "rejected" && <input name="decisionNote" placeholder="Reason" className="input w-40 py-1 text-xs" />}
      <Submit className="btn-secondary btn-sm">Update</Submit>
    </ActionForm>
  );
}
