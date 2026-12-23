import Link from "next/link";
import type { Ctx } from "@/lib/auth";
import { setupProgress } from "@/lib/setup-progress";
import { RowAction } from "@/components/quick-form";
import { setChecklistHidden } from "./setup-actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

/** The setup checklist for a school's admins, until every step is done or they hide it (C-EDU-070). */
export async function SetupChecklist({ ctx }: { ctx: Ctx }) {
  const { t } = await getT();
  const p = await setupProgress(ctx);
  if (p.hidden || p.done === p.total) return null;
  const share = Math.round((p.done / p.total) * 100);
  return (
    <section className="card space-y-3" data-testid="setup-checklist">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="font-semibold">{t("Set up")}{" "}{ctx.school.name}</h2>
          <p className="muted text-sm">{fill(t("%s of %s steps done."), p.done, p.total)}{p.next ? <>{" "}{fill(t("Next: %s."), t(p.next.title))}</> : null}</p></div>
        <RowAction action={setChecklistHidden} hidden={{ hide: "on" }} label={t("Hide this list")} />
      </div>
      <div className="h-2 w-full rounded bg-stone-100" aria-hidden><div className="h-2 rounded bg-brand-600" style={{ width: `${share}%` }} /></div>
      <ol className="space-y-2 text-sm">
        {p.steps.map((x, i) => (
          <li key={x.key} className="flex items-start gap-2">
            <span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${x.done ? "bg-green-100 text-green-800" : "bg-stone-100 text-stone-600"}`}>{x.done ? "✓" : i + 1}</span>
            <span className={x.done ? "text-stone-400 line-through" : ""}>{x.done ? t(x.title) : <Link className="text-brand-700 underline" href={x.href}>{t(x.title)}</Link>}{!x.done && <span className="muted block text-xs">{t(x.why)}</span>}</span>
          </li>
        ))}
      </ol>
      <p className="muted text-xs">{t("Stuck on a step? The")}{" "}<Link className="underline" href="/help">{t("help centre")}</Link>{" "}{t("explains each one.")}</p>
    </section>
  );
}
