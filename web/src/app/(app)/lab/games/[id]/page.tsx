import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { gameView } from "@/lib/games";
import { errorMessage } from "@/lib/app-api";
import { GameLive } from "./live";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Game") };
}

export default async function Game({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("learning.teach", "learning.study");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let view: Awaited<ReturnType<typeof gameView>>;
  try { view = await gameView(ctx, id); } catch (e) {
    return <div className="space-y-3"><Link href="/lab" className="text-sm text-stone-500">{t("← Learning lab")}</Link><p>{errorMessage(e)}</p></div>;
  }
  return (
    <div className="space-y-4">
      <Link href="/lab" className="text-sm text-stone-500">{t("← Learning lab")}</Link>
      <GameLive initial={JSON.parse(JSON.stringify(view))} />
    </div>
  );
}
