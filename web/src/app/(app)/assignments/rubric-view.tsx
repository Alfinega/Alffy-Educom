import type { Rubric } from "@/lib/rubric";
import { getT } from "@/lib/i18n";

/** The rubric as a table. With picks, the chosen level of each criterion is highlighted; with name, each level is a radio button for marking. */
export async function RubricTable({ rubric, picks, name }: { rubric: Rubric; picks?: number[] | null; name?: string }) {
  const { t } = await getT();
  return (
    <div className="overflow-x-auto">
      <table className="table text-xs">
        <thead><tr><th>{t("Criterion")}</th><th>{t("Levels")}</th></tr></thead>
        <tbody>{rubric.criteria.map((c, i) => (
          <tr key={i}>
            <td className="font-medium">{c.name}</td>
            <td><div className="flex flex-wrap gap-1">{c.levels.map((l, j) => name ? (
              <label key={j} className="flex items-center gap-1 rounded border border-stone-200 px-2 py-1">
                <input type="radio" name={`pick-${i}`} value={j} defaultChecked={picks?.[i] === j} required /> {l.label} ({l.points})
              </label>
            ) : (
              <span key={j} className={`rounded px-2 py-1 ${picks?.[i] === j ? "bg-brand-600 text-white" : "bg-stone-100"}`}>{l.label} ({l.points})</span>
            ))}</div></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
