"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { emailReportCards } from "./actions";

/** Sends every learner's report card PDF to their guardians' email (C-EDU-036). */
export function EmailReportCards({ term, stream }: { term: string; stream: string }) {
  return (
    <ActionForm action={emailReportCards} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="term" value={term} />
      <input type="hidden" name="stream" value={stream} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" /> These results are final</label>
      <Submit className="btn-secondary">Email report cards to parents</Submit>
    </ActionForm>
  );
}
