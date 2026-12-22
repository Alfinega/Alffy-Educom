import { ActionForm, Submit } from "./action-form";
import { appealItem } from "@/app/(app)/feed/actions";

/** Lets the author appeal once against something the school hid, or shows how their appeal stands (C-EDU-056). */
export function Appeal({ kind, id, status }: { kind: string; id: string; status?: string }) {
  if (status) return <span className="text-xs text-stone-500">{status === "open" ? "Appeal sent, waiting for the school" : status === "restored" ? "Appeal accepted" : "Appeal turned down"}</span>;
  return (
    <details className="inline-block text-xs"><summary className="cursor-pointer text-brand-700">Appeal</summary>
      <ActionForm action={appealItem} className="mt-1 flex gap-1"><input type="hidden" name="kind" value={kind} /><input type="hidden" name="targetId" value={id} />
        <input name="reason" aria-label="Why it should come back" placeholder="Why should it come back?" className="input py-1 text-xs" required /><Submit className="btn-secondary btn-sm">Send</Submit></ActionForm>
    </details>
  );
}
