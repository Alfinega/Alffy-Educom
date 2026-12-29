"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FileKind } from "@/lib/workspace-rules";
import { problemText } from "@/lib/office/notes";
import { useT } from "@/lib/i18n-client";
import { openWorkspace } from "./actions";

const ACCEPT: Partial<Record<FileKind, string>> = { doc: ".docx,.txt,.md", sheet: ".xlsx", slides: ".pptx", code: ".html,.htm,.css,.js" };
const ALL = Object.values(ACCEPT).join(",");

/** Opens a Word, Excel, PowerPoint, text or web page file (C-EDU-130). The browser reads it; only its words and numbers are saved, so nothing is uploaded. */
export function OpenFile({ kind }: { kind?: FileKind }) {
  const t = useT(), router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [choose, setChoose] = useState<{ name: string; bytes: Uint8Array; sheets: string[] } | null>(null);
  const [done, setDone] = useState<{ id: string; notes: string[] } | null>(null);

  const open = (name: string, bytes: Uint8Array, sheet?: string) => start(async () => {
    setError(null); setDone(null);
    try {
      const { openFile, sheetsIn, extOf } = await import("@/lib/office/files");
      if (!sheet) { const sheets = sheetsIn(name, bytes); if (sheets.length > 1) { setChoose({ name, bytes, sheets }); return; } }
      setChoose(null);
      const o = openFile(name, bytes, sheet);
      const r = await openWorkspace({ kind: o.kind, title: o.title, content: o.content, from: extOf(name), notes: o.notes });
      if (!r.id) setError(r.error ?? t("The file couldn't be opened. Please try again."));
      else if (r.notes?.length) setDone({ id: r.id, notes: r.notes });
      else router.push(`/workspace/${r.id}`);
    } catch (e) {
      setChoose(null);
      setError(problemText(e, t) ?? t("The file couldn't be opened. Please try again."));
    }
  });
  const picked = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { setChoose(null); setDone(null); setError(problemText(await tooBig(), t)); return; }
    open(f.name, new Uint8Array(await f.arrayBuffer()));
  };
  return (
    <section className="card space-y-3" data-testid="open-file">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => input.current?.click()}>{pending ? t("Opening…") : t("Open a file from this device")}</button>
        <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={t("Open a file from this device")} accept={(kind && ACCEPT[kind]) || ALL} onChange={(e) => { void picked(e.target.files?.[0]); e.target.value = ""; }} />
        <p className="muted min-w-0 flex-1 text-sm">{t("Word, Excel, PowerPoint, text and web page files, up to 10 MB. The file stays on your device; EDUCOM saves a copy of its words and numbers.")}</p>
      </div>
      {choose && (
        <div className="space-y-2" role="group" aria-label={t("Which sheet?")}><p className="text-sm font-semibold">{t("Which sheet?")}</p>
          <div className="flex flex-wrap gap-2">{choose.sheets.map((s) => <button key={s} type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => open(choose.name, choose.bytes, s)}>{s}</button>)}</div></div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {done && (
        <div role="status" className="space-y-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm"><p className="font-semibold">{t("Opened, with some differences:")}</p>
          <ul className="list-disc space-y-1 ps-5">{done.notes.map((n) => <li key={n}>{n}</li>)}</ul><Link href={`/workspace/${done.id}`} className="btn inline-block">{t("Go to the file")}</Link></div>
      )}
    </section>
  );
}
const tooBig = async () => { const { OfficeFileError } = await import("@/lib/office/package"); return new OfficeFileError("too_big", [10]); };
