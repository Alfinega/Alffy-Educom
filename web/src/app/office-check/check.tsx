"use client";
import { useState } from "react";
import { OpenFile } from "../(app)/workspace/open-file";
import { DocEditor, SheetEditor, SlidesEditor } from "../(app)/workspace/[id]/editors";
import { SideNav } from "@/components/app-nav";
import { openFile, type Opened } from "@/lib/office/files";
export function Check({ groups }: { groups: { label: string; items: { href: string; label: string }[] }[] }) {
  const [o, setO] = useState<Opened | null>(null), [e, setE] = useState("");
  const [n, setN] = useState(0);
  const c = (o?.content ?? {}) as { markdown?: string; cells?: string[][]; slides?: never[] };
  const common = { id: "x", title: o?.title ?? "", version: 1, canEdit: true };
  return <div className="mx-auto max-w-5xl space-y-6 p-4">
    <div className="w-64"><SideNav groups={groups} /></div>
    <OpenFile />
    <label className="block">Editor test <input type="file" aria-label="Editor test" onChange={async (x) => { const f = x.target.files?.[0]; if (!f) return; try { setO(openFile(f.name, new Uint8Array(await f.arrayBuffer()))); setN(n + 1); setE(""); } catch (y) { setE(String((y as { code?: string }).code)); } }} /></label><p>{e}</p>
    <button className="btn-secondary" onClick={() => { setO({ kind: "sheet", title: "Big", notes: [], content: { cells: Array.from({ length: 450 }, (_, i) => [`Learner ${i + 1}`, String(i), `=B${i + 1}*2`]) } }); setN(n + 1); }}>Big sheet</button>
    {o?.kind === "doc" && <DocEditor key={n} {...common} markdown={c.markdown!} />}
    {o?.kind === "sheet" && <SheetEditor key={n} {...common} cells={c.cells!} />}
    {o?.kind === "slides" && <SlidesEditor key={n} {...common} slides={c.slides!} />}
  </div>;
}
