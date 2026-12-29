import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { scalesView } from "@/lib/grade-scales-admin";
import { bandsToText, SCALE_TEMPLATES } from "@/lib/grade-scales";
import { ActionForm, Submit } from "@/components/action-form";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { removeGradeScale, saveGradeScale } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Grade scales by class") };
}

/** Bands and pass marks for some class levels, such as O-Level, A-Level and Cambridge (C-EDU-120). */
export default async function GradeScales({ searchParams }: PageProps<"/settings/grade-scales">) {
  const { t } = await getT();
  const ctx = await requirePage("settings.manage");
  const { own, scales, levels } = await scalesView(ctx);
  const from = (await searchParams).from;
  const start = SCALE_TEMPLATES.find((x) => x.key === from);
  const using = new Map(scales.flatMap((x) => x.levelIds.map((l) => [l, x] as const)));
  const rest = levels.filter((l) => l.marks && !using.has(l.id));
  const form = (v: { id?: string; name: string; passMark: number; bands: string; levelIds: string[] }, key: string) => (
    <ActionForm key={key} action={saveGradeScale} className="grid gap-4 sm:grid-cols-3">
      <input type="hidden" name="id" value={v.id ?? ""} />
      <div className="sm:col-span-2"><label className="label" htmlFor={`${key}-name`}>{t("Scale name")}</label><input id={`${key}-name`} name="name" className="input" required maxLength={40} defaultValue={v.name} /></div>
      <div><label className="label" htmlFor={`${key}-pass`}>{t("Pass mark")}</label><input id={`${key}-pass`} name="passMark" type="number" min={0} max={100} step="0.5" className="input" required defaultValue={v.passMark} /></div>
      <div className="sm:col-span-3"><label className="label" htmlFor={`${key}-bands`}>{t("Grade scale: one band per line as grade, minimum mark, points, remark")}</label>
        <textarea id={`${key}-bands`} name="bands" rows={8} className="input font-mono text-xs" required defaultValue={v.bands} /></div>
      <fieldset className="sm:col-span-3"><legend className="label">{t("Classes that use this scale")}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">{levels.map((l) => {
          const other = using.get(l.id);
          return (
            <label key={l.id} className={`flex items-center gap-2 text-sm ${l.marks ? "" : "text-stone-400"}`}>
              <input type="checkbox" name="levels" value={l.id} defaultChecked={v.levelIds.includes(l.id)} disabled={!l.marks} />{" "}{l.name}
              {!l.marks ? <span className="text-xs">{t("(new curriculum, no grades)")}</span> : other && other.id !== v.id ? <span className="text-xs text-stone-500">{fill(t("(now on %s)"), other.name)}</span> : null}
            </label>
          );
        })}</div></fieldset>
      <div className="sm:col-span-3"><Submit>{t("Save this scale")}</Submit></div>
    </ActionForm>
  );

  return (
    <div className="space-y-6">
      <div>
        <Link href="/settings" className="text-sm text-stone-500">{t("← Settings")}</Link>
        <h1 className="h1">{t("Grade scales by class")}</h1>
        <p className="muted">{t("Give O-Level, A-Level or Cambridge classes their own grades and pass mark. A class without its own scale uses the school's scale in Settings.")}</p>
        <p className="muted mt-1">{t("Marks never change. Report cards work out the letter grade from the mark, so a change here also shows on report cards already published for those classes.")}</p>
      </div>

      <section className="card space-y-1 text-sm">
        <h2 className="h2">{t("The school's own scale")}</h2>
        <p>{own.scale.map((b) => `${b.grade} ${b.min}+`).join(" · ")} · {t("Pass mark")} {own.passMark}</p>
        <p className="muted">{rest.length ? fill(t("Used by %s."), rest.map((l) => l.name).join(", ")) : t("No class uses it now.")} <Link href="/settings" className="text-brand-700 underline">{t("Change it in Settings")}</Link></p>
      </section>

      {scales.map((x) => (
        <section key={x.id} className="card space-y-4">
          <h2 className="h2">{x.name}</h2>
          {form({ id: x.id, name: x.name, passMark: x.passMark, bands: bandsToText(x.scale), levelIds: x.levelIds }, x.id)}
          <details className="text-sm"><summary className="cursor-pointer text-stone-500">{t("Remove this scale")}</summary>
            <ActionForm action={removeGradeScale} className="mt-2 flex flex-wrap items-center gap-3">
              <input type="hidden" name="id" value={x.id} />
              <label className="flex items-center gap-2"><input type="checkbox" name="sure" />{" "}{t("Its classes go back to the school's own scale")}</label>
              <Submit className="btn-secondary">{t("Remove")}</Submit>
            </ActionForm></details>
        </section>
      ))}

      <section className="card space-y-4" id="new">
        <h2 className="h2">{t("Add a scale")}</h2>
        <p className="muted">{t("Start from one of these, then change it to your school's own bands. They are common practice, not UNEB's or Cambridge's official boundaries.")}</p>
        <div className="flex flex-wrap gap-2">{SCALE_TEMPLATES.map((x) => <Link key={x.key} href={`/settings/grade-scales?from=${x.key}#new`} className={start?.key === x.key ? "btn" : "btn-secondary"}>{x.name}</Link>)}</div>
        {form({ name: start?.name ?? "", passMark: start?.passMark ?? own.passMark, bands: bandsToText(start?.scale ?? own.scale), levelIds: [] }, `new-${start?.key ?? "own"}-${scales.length}`)}
      </section>
    </div>
  );
}
