import Link from "next/link";
import { ErrorScreen } from "@/components/errors/error-screen";
import { BackButton } from "@/components/errors/error-actions";
import { getT } from "@/lib/i18n";

export default async function SiteNotFound() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-6xl px-5">
      <ErrorScreen code="Error 404" title={t("We couldn't find that page")}
        actions={<><Link href="/" className="btn">{t("Go to the home page")}</Link><BackButton fallback="/" /><Link href="/contact" className="btn-secondary">{t("Contact us")}</Link></>}>
        <p>{t("The link may be old or mistyped, or the page has moved.")}</p>
      </ErrorScreen>
    </div>
  );
}
