import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { simOf } from "@/lib/sims";
import { teachOptions } from "@/lib/learning";
import { SimWithActivity } from "./set-activity";

export const metadata: Metadata = { title: "Simulation" };

export default async function SimPage({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await requirePage("learning.teach", "learning.study");
  const sim = simOf((await params).key);
  if (!sim) notFound();
  const picks = ctx.perms.has("learning.teach") ? (await teachOptions(ctx)).pairs.map((p) => ({ value: p.value, label: p.label })) : [];
  return (
    <div className="space-y-4">
      <div><Link href="/lab/sims" className="text-sm text-stone-500">← Simulations</Link><h1 className="h1">{sim.title}</h1><p className="muted">{sim.summary}</p></div>
      <SimWithActivity sim={sim} picks={picks} />
    </div>
  );
}
