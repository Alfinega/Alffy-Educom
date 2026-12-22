import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { SIMS } from "@/lib/sims";

export const metadata: Metadata = { title: "Science simulations" };

/** Science simulations (C-EDU-082). */
export default async function Sims() {
  await requirePage("learning.teach", "learning.study");
  return (
    <div className="space-y-6">
      <div><Link href="/lab" className="text-sm text-stone-500">← Learning lab</Link><h1 className="h1">Science simulations</h1>
        <p className="muted">Change the settings and watch what happens. Each one uses the simple model taught in school, stated on its page.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SIMS.map((s) => <Link key={s.key} href={`/lab/sims/${s.key}`} className="card block hover:border-stone-400"><p className="muted text-xs">{s.subject}</p><h2 className="h2">{s.title}</h2><p className="text-sm">{s.summary}</p></Link>)}
      </div>
    </div>
  );
}
