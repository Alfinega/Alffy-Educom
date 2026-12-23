import type { Metadata } from "next";
import { requireCtx } from "@/lib/auth";
import { describeCode } from "@/lib/qr-attendance";
import { CheckIn } from "./check-in";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Check in") };
}

export default async function Attend({ params }: PageProps<"/attend/[code]">) {
  const { t } = await getT();
  const ctx = await requireCtx();
  const { code } = await params;
  const info = await describeCode(ctx, decodeURIComponent(code));
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="h1">{t("Check in")}</h1>
      {!info ? <div className="card muted">{t("That code isn't an EDUCOM register for")}{" "}{ctx.school.name}{t(". If you have more than one school, switch to the right one and scan again.")}</div>
        : !info.open ? <div className="card muted">{t("The register for")}{" "}{info.className}{" "}{t("has closed. Ask your teacher.")}</div>
        : <div className="card space-y-3"><p>{t("Register for")}{" "}<strong>{info.className}</strong>, {ctx.school.name}.</p><CheckIn code={decodeURIComponent(code)} needsLocation={info.locationCheck} /></div>}
    </div>
  );
}
