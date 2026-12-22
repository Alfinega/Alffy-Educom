import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { overrides } from "@/lib/i18n";
import { KEYS, LOCALES, builtIn, isLocale, type Locale } from "@/lib/i18n-dict";
import { ActionForm, Submit } from "@/components/action-form";
import { saveTranslations } from "./actions";

export const metadata: Metadata = { title: "Translations" };

/** EDUCOM staff: check and correct the words EDUCOM shows in each language (C-EDU-087). An empty box uses EDUCOM's draft. */
export default async function Translations({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const ctx = await requireCtx();
  if (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin") redirect("/dashboard");
  const q = (await searchParams).lang;
  const lang: Exclude<Locale, "en"> = isLocale(q) && q !== "en" ? q : "sw";
  const o = (await overrides())[lang] ?? {};
  const dir = LOCALES.find((l) => l.code === lang)!.dir;
  return (
    <div className="space-y-4">
      <div><h1 className="h1">Translations</h1>
        <p className="muted">EDUCOM&apos;s menus and frame in each language. The grey text is EDUCOM&apos;s draft; type a correction to replace it, or clear the box to go back to the draft. {Object.keys(o).length} corrected so far.</p></div>
      <nav className="flex flex-wrap gap-2">{LOCALES.filter((l) => l.code !== "en").map((l) => <Link key={l.code} href={`?lang=${l.code}`} className={l.code === lang ? "btn" : "btn-secondary"}>{l.name}</Link>)}</nav>
      <ActionForm action={saveTranslations} className="space-y-2">
        <input type="hidden" name="lang" value={lang} />
        <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>English</th><th>{LOCALES.find((l) => l.code === lang)!.name}</th></tr></thead>
          <tbody>{KEYS.map((k, i) => <tr key={k}><td>{k}</td><td><input name={`k${i}`} dir={dir} lang={lang} className="input" defaultValue={o[k] ?? ""} placeholder={builtIn(lang, k)} aria-label={`${k} in ${lang}`} /></td></tr>)}</tbody></table></div>
        <Submit>Save corrections</Submit>
      </ActionForm>
    </div>
  );
}
