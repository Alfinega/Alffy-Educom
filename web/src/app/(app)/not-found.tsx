import Link from "next/link";
import { ErrorScreen } from "@/components/errors/error-screen";
import { BackButton } from "@/components/errors/error-actions";
import { getT } from "@/lib/i18n";

/** A record that doesn't exist, or isn't in the school you're signed in to. */
export default async function AppNotFound() {
  const { t } = await getT();
  return (
    <ErrorScreen code="Error 404" title={t("We couldn't find that")}
      actions={<><Link href="/dashboard" className="btn">{t("Go to dashboard")}</Link><BackButton fallback="/dashboard" /></>}>
      <p>{t("It may have been deleted or moved, or it belongs to a different school. If you work in more than one school, switch school and try again.")}</p>
    </ErrorScreen>
  );
}
