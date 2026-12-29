import type { Metadata } from "next";
import { getT } from "@/lib/i18n";
import { OfficeHome } from "../office-home";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Code") };
}

export default function Page() { return <OfficeHome kind="code" />; }
