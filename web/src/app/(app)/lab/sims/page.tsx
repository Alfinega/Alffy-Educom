import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { SIMS } from "@/lib/sims";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Science simulations") };
}

/** Science simulations (C-EDU-082). */
export default async function Sims() {
  const { t } = await getT();
  await requirePage("learning.teach", "learning.study");
  return (
    <div className="space-y-6">
      <div><Link href="/lab" className="text-sm text-stone-500">{t("← Learning lab")}</Link><h1 className="h1">{t("Science simulations")}</h1>
        <p className="muted">{t("Change the settings and watch what happens. Each one uses the simple model taught in school, stated on its page.")}</p></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SIMS.map((s) => <Link key={s.key} href={`/lab/sims/${s.key}`} className="card block hover:border-stone-400"><p className="muted text-xs">{t(s.subject)}</p><h2 className="h2">{t(s.title)}</h2><p className="text-sm">{t(s.summary)}</p></Link>)}
      </div>
    </div>
  );
}
