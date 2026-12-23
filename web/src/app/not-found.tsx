import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ErrorScreen } from "@/components/errors/error-screen";
import { BackButton } from "@/components/errors/error-actions";
import { APP_EMBED_COOKIE } from "@/lib/app-session";
import { getT } from "@/lib/i18n";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** Any address that matches no page. Inside the EDUCOM apps there's no public home page, so it offers EDUCOM's start instead. */
export default async function NotFound() {
  const { t } = await getT();
  const inApp = (await cookies()).get(APP_EMBED_COOKIE)?.value === "1";
  return (
    <ErrorScreen code="Error 404" title={t("We couldn't find that page")} fullPage
      actions={<>
        <Link href={inApp ? "/start" : "/"} className="btn">{inApp ? "Back to EDUCOM" : "Go to the home page"}</Link>
        <BackButton fallback={inApp ? "/start" : "/"} />
        {!inApp && <Link href="/start" className="btn-secondary">{t("Open EDUCOM")}</Link>}
      </>}>
      <p>{t("The link may be old or mistyped, or the page has moved. Check the address, or start again from")}{" "}{inApp ? "your dashboard" : "the home page"}.</p>
    </ErrorScreen>
  );
}
