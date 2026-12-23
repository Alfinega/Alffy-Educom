import Link from "next/link";
import type { Waiting } from "@/lib/approvals";
import { getT } from "@/lib/i18n";

/** "Waiting for you": the approval-chain steps only this person (or their level) can move on. */
export async function WaitingCard({ items }: { items: Waiting[] }) {
  const { t } = await getT();
  return (
    <section className="card">
      <h2 className="h2 mb-3">{t("Waiting for you")}</h2>
      {!items.length && <p className="muted text-sm">{t("Nothing needs your approval right now.")}</p>}
      <ul className="divide-y divide-stone-100">
        {items.map((w) => (
          <li key={w.label}>
            <Link href={w.href} className="flex items-center justify-between gap-3 py-2 text-sm hover:text-brand-700">
              <span>{t(w.label)}{w.note && <span className="muted block text-xs">{t(w.note)}</span>}</span>
              <span className="badge tabular-nums">{w.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Stat({ label, value, href, hint }: { label: string; value: string | number; href?: string; hint?: string }) {
  const body = (<>
    <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div>
    <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
    {hint && <div className="muted mt-1 text-xs">{hint}</div>}
  </>);
  return href ? <Link href={href} className="card hover:border-brand-500">{body}</Link> : <div className="card">{body}</div>;
}
