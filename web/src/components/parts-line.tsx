import { formatUGX } from "@/lib/money";
import { nextPart, partsState, type Part } from "@/lib/billing-cycles";

/** One line about an invoice paid in monthly parts: how many parts, the next one, and any that are late (C-EDU-043). */
export function PartsLine({ parts, paid, today }: { parts: Part[] | undefined; paid: number; today: string }) {
  if (!parts?.length) return null;
  const st = partsState(parts, paid, today);
  const next = nextPart(st);
  const late = st.filter((p) => p.late);
  return (
    <div className="text-xs text-stone-500">
      Monthly, {parts.length} parts{next ? ` · next ${formatUGX(next.owed)} by ${next.dueOn}` : " · all paid"}
      {late.length > 0 && <span className="font-medium text-red-700"> · {late.length} late</span>}
    </div>
  );
}

