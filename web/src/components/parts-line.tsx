import { formatUGX } from "@/lib/money";
import { nextPart, partsState, type Part } from "@/lib/billing-cycles";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

/** One line about an invoice paid in monthly parts: how many parts, the next one, and any that are late (C-EDU-043). */
export async function PartsLine({ parts, paid, today }: { parts: Part[] | undefined; paid: number; today: string }) {
  const { t } = await getT();
  if (!parts?.length) return null;
  const st = partsState(parts, paid, today);
  const next = nextPart(st);
  const late = st.filter((p) => p.late);
  return (
    <div className="text-xs text-stone-500">
      {t("Monthly,")}{" "}{parts.length} parts{next ? fill(t(" · next %s by %s"), formatUGX(next.owed), next.dueOn) : t(" · all paid")}
      {late.length > 0 && <span className="font-medium text-red-700"> · {late.length} late</span>}
    </div>
  );
}

