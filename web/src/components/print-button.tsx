"use client";
import { useT } from "@/lib/i18n-client";
export function PrintButton() {
  const t = useT();
  return <button className="btn-secondary" onClick={() => window.print()}>{t("Print or save as PDF")}</button>;
}
