import type { ReactNode } from "react";
import { getT } from "@/lib/i18n";

/* Small, dependency-free charts that render on the server. One hue (the school's accent),
   values in text colours, a hover tooltip on every mark, and a table view for each chart. */

export async function StatTile({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  const { t } = await getT();
  return (
    <div className="card" data-testid="stat">
      <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{t(label)}</div>
      <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
      {note && <div className="mt-1 text-xs text-stone-500">{note}</div>}
    </div>
  );
}

export type BarRow = { label: string; value: number; display?: string; note?: string; strong?: boolean };

/** Ranked horizontal bars. `max` defaults to the largest value; pass 100 for percentages. */
export function BarList({ rows, max, empty = "Nothing to show yet.", unit = "" }: { rows: BarRow[]; max?: number; empty?: string; unit?: string }) {
  if (!rows.length) return <p className="muted text-sm">{empty}</p>;
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5" role="list">
      {rows.map((r) => {
        const w = Math.max(0, Math.min(100, (r.value / top) * 100));
        const shown = r.display ?? `${r.value}${unit}`;
        return (
          <li key={r.label} className="group relative">
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className={`min-w-0 truncate ${r.strong ? "font-semibold" : ""}`}>{r.label}</span>
              <span className="shrink-0 tabular-nums text-stone-700">{shown}</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-stone-100" aria-hidden>
              <div className={`h-full rounded-full ${r.strong ? "bg-brand-700" : "bg-brand-500"}`} style={{ width: `${w}%`, minWidth: r.value > 0 ? 4 : 0 }} />
            </div>
            {r.note && (
              <span role="tooltip" className="pointer-events-none absolute right-0 top-full z-10 mt-1 hidden chart-tip group-hover:block">
                {r.note}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Vertical columns over time (e.g. daily attendance). Hover a column for its value. */
export async function Columns({ points, max = 100, unit = "%", empty = "Nothing to show yet." }: { points: { label: string; value: number | null; note?: string }[]; max?: number; unit?: string; empty?: string }) {
  const { t } = await getT();
  if (!points.some((p) => p.value !== null)) return <p className="muted text-sm">{empty}</p>;
  return (
    <div>
      <div className="flex h-40 items-end gap-1 border-b border-stone-200 sm:gap-1.5" role="img" aria-label={t("Column chart; values are in the table below")}>
        {points.map((p) => (
          <div key={p.label} className="group relative flex h-full flex-1 items-end">
            <div className="w-full rounded-t bg-brand-500 group-hover:bg-brand-700" style={{ height: p.value === null ? 0 : `${Math.max(2, (p.value / max) * 100)}%` }} />
            <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap chart-tip group-hover:block">
              {p.label}: {p.value === null ? t("not marked") : `${p.value}${unit}`}{p.note ? ` · ${p.note}` : ""}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-stone-500"><span>{points[0]?.label}</span><span>{points[points.length - 1]?.label}</span></div>
    </div>
  );
}

/** "Show as a table" under a chart, for screen readers, printing and exact numbers. */
export async function TableView({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return null;
  const { t } = await getT();
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs text-stone-500">{t("Show as a table")}</summary>
      <table className="table mt-2">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? "tabular-nums" : ""}>{c}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}

export function ChartCard({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2 className="h2">{title}</h2>
      {sub && <p className="muted mb-4 text-sm">{sub}</p>}
      {!sub && <div className="mb-4" />}
      {children}
    </section>
  );
}
