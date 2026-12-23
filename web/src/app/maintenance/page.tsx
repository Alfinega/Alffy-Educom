import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ErrorScreen } from "@/components/errors/error-screen";
import { RetryButton } from "@/components/errors/error-actions";
import { maintenanceMessage, maintenanceOn, maintenanceUntil } from "@/lib/maintenance";
import { getT } from "@/lib/i18n";

export const metadata: Metadata = { title: "Maintenance", robots: { index: false } };

export default async function Maintenance() {
  const { t } = await getT();
  await connection();
  if (!maintenanceOn()) notFound();
  const until = maintenanceUntil(), message = maintenanceMessage();
  return (
    <ErrorScreen code="Maintenance" title={t("EDUCOM is being updated")} tone="warn" fullPage actions={<RetryButton label={t("Check again")} />}>
      <p>{message ?? "We're making EDUCOM better and it will be back shortly."}{until ? ` We expect to be back by ${until}.` : ""}</p>
      <p>{t("Nothing you saved is lost. Pages you've opened before on this device still open, and changes you make there are kept and sent when we're back.")}</p>
    </ErrorScreen>
  );
}
