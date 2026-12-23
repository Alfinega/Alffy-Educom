import { stopImpersonation } from "@/app/(app)/impersonation/actions";
import { getT } from "@/lib/i18n";

/** Shown on every page while EDUCOM staff are signed in as someone else. It can't be hidden. */
export async function SupportBanner({ imp, userName }: { imp: { by: { name: string }; endsAt: Date; reason: string }; userName: string }) {
  const { t } = await getT();
  const ends = imp.endsAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
  return (
    <div role="alert" data-testid="support-banner" className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 bg-red-700 px-3 py-2 text-sm text-white sm:px-6">
      <p><b>{t("Support session:")}</b> {imp.by.name}{" "}{t("is signed in as")}{" "}<b>{userName}</b> until {ends}{t(". Everything here is logged. Reason:")}{" "}{imp.reason}</p>
      <form action={stopImpersonation}><button className="rounded-md bg-white px-3 py-1 font-medium text-red-700 hover:bg-red-50">{t("Stop and return")}</button></form>
    </div>
  );
}
