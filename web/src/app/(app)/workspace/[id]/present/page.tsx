import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getFile, mayUseWorkspace } from "@/lib/workspace";
import type { Slide } from "@/lib/workspace-rules";
import { errorMessage } from "@/lib/app-api";
import { Presenter } from "../editors";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Presenting") };
}

export default async function Present({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!mayUseWorkspace(ctx)) redirect("/dashboard");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let f: Awaited<ReturnType<typeof getFile>> | null = null, problem: string | null = null;
  try { f = await getFile(ctx, id); } catch (e) { problem = errorMessage(e); }
  if (!f) return <div className="space-y-2"><Link href="/workspace" className="text-sm text-stone-500">{t("← Office")}</Link><p>{problem}</p></div>;
  if (f.kind !== "slides") notFound();
  return <Presenter title={f.title} slides={((f.content as { slides: Slide[] }).slides ?? [])} />;
}
