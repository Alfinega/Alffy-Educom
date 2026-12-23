import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { ELEMENTS, MODELS, modelOf } from "@/lib/molecules";
import { DeviceCheck, MoleculeView } from "@/components/views-3d";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("3D models and AR") };
}

/** 3D models with augmented reality where the device supports it (C-EDU-083). */
export default async function Lab3d({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { t } = await getT();
  await requirePage("learning.teach", "learning.study");
  const model = modelOf((await searchParams).m ?? "") ?? MODELS[0];
  const els = [...new Set(model.atoms.map((a) => a.el))];
  return (
    <div className="space-y-4">
      <div><Link href="/lab" className="text-sm text-stone-500">{t("← Learning lab")}</Link><h1 className="h1">{t("3D models and AR")}</h1>
        <p className="muted">{t("Turn a molecule to see its shape. On a phone or tablet that supports it, you can place it in the room around you.")}</p></div>
      <nav className="flex flex-wrap gap-2" aria-label={t("Models")}>
        {MODELS.map((m) => <Link key={m.key} href={`/lab/3d?m=${m.key}`} className={m.key === model.key ? "btn" : "btn-secondary"}>{t(m.name)}</Link>)}
      </nav>
      <section className="space-y-2">
        <h2 className="h2">{t(model.name)} <span className="muted text-base">{model.formula}</span></h2>
        <p className="text-sm" data-testid="shape">{t("Shape:")}{" "}{t(model.shape)}{t(". Atoms:")}{" "}{els.map((e) => `${t(ELEMENTS[e]?.name ?? e)} (${model.atoms.filter((a) => a.el === e).length})`).join(", ")}.</p>
        <MoleculeView model={model} />
      </section>
      <section className="card space-y-1"><h2 className="h2">{t("This device")}</h2><DeviceCheck /><p className="muted text-xs">{t("AR works in Chrome on many Android phones (with Google Play Services for AR) and on AR headsets. iPhones don't offer browser AR yet; they show the 3D view.")}</p></section>
    </div>
  );
}
