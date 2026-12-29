"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { colName, display, evaluate } from "@/lib/sheet-eval";
import { SHEET_COLS, SHEET_ROWS, SLIDES_MAX, markdownToHtml, type FileKind, type Slide } from "@/lib/workspace-rules";
import { saveWorkspace } from "../actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

/* Office suite editors (C-EDU-084). Each keeps the file's version so a save based on an older copy is refused. */

type Common = { id: string; title: string; version: number; canEdit: boolean };

function useSaver(p: Common) {
  const [title, setTitle] = useState(p.title);
  const [version, setVersion] = useState(p.version);
  const [msg, setMsg] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const save = (content: unknown) => start(async () => {
    const r = await saveWorkspace(p.id, title, content, version);
    if (r.version) { setVersion(r.version); setDirty(false); }
    setMsg(r.error ?? r.ok ?? null);
  });
  return { title, setTitle, version, msg, dirty, setDirty, pending, save };
}

function Bar({ s, onSave, extra }: { s: ReturnType<typeof useSaver>; onSave: () => void; extra?: React.ReactNode }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input aria-label={t("Name")} className="input max-w-md text-lg font-semibold" value={s.title} onChange={(e) => { s.setTitle(e.target.value); s.setDirty(true); }} />
      <button type="button" className="btn" disabled={s.pending} onClick={onSave} data-testid="save">{s.pending ? t("Saving…") : s.dirty ? t("Save") : t("Saved")}</button>
      {extra}
      <span className="muted text-sm" role="status">{s.msg ?? fill(t("Version %s"), s.version)}</span>
    </div>
  );
}

/** Saves what's on screen as a Word, Excel or PowerPoint file, made in the browser (C-EDU-130). */
async function saveOffice(kind: FileKind, title: string, content: unknown) {
  const { officeFile } = await import("@/lib/office/files");
  const f = officeFile(kind, title || "file", content);
  if (!f) return;
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: f.contentType })); a.download = f.fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const OfficeButton = ({ kind, title, content, label }: { kind: FileKind; title: string; content: unknown; label: string }) =>
  <button type="button" className="btn-secondary" onClick={() => void saveOffice(kind, title, content)} data-testid="download-office">{label}</button>;

export function DocEditor(p: Common & { markdown: string }) {
  const t = useT();
  const s = useSaver(p);
  const [md, setMd] = useState(p.markdown);
  const html = useMemo(() => markdownToHtml(md), [md]);
  return (
    <div className="space-y-3">
      {p.canEdit ? <Bar s={s} onSave={() => s.save({ markdown: md })} extra={<OfficeButton kind="doc" title={s.title} content={{ markdown: md }} label={t("Download Word (.docx)")} />} />
        : <OfficeButton kind="doc" title={p.title} content={{ markdown: md }} label={t("Download Word (.docx)")} />}
      <div className={p.canEdit ? "grid gap-3 lg:grid-cols-2" : ""}>
        {p.canEdit && <textarea aria-label={t("Document text")} className="input min-h-[28rem] font-mono text-sm" value={md} onChange={(e) => { setMd(e.target.value); s.setDirty(true); }} placeholder={"# Heading\n\nWrite here. **bold**, *italic*, - lists, 1. numbered lists, [links](https://example.org)"} />}
        <article className="card doc-text min-w-0 overflow-x-auto" data-testid="doc-preview" dangerouslySetInnerHTML={{ __html: html || "<p class='muted'>Nothing written yet.</p>" }} />
      </div>
    </div>
  );
}

export function SheetEditor(p: Common & { cells: string[][] }) {
  const t = useT();
  const s = useSaver(p);
  const [cells, setCells] = useState(p.cells);
  const [sel, setSel] = useState<{ r: number; c: number } | null>(null);
  const values = useMemo(() => evaluate(cells), [cells]);
  const cols = Math.max(...cells.map((r) => r.length), 1);
  const set = (r: number, c: number, v: string) => { setCells((g) => g.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row))); s.setDirty(true); };
  const addRow = () => { if (cells.length < SHEET_ROWS) { setCells((g) => [...g, Array(cols).fill("")]); setFrom(Math.floor(cells.length / PAGE)); s.setDirty(true); } };
  const addCol = () => { if (cols < SHEET_COLS) { setCells((g) => g.map((r) => [...r, ...Array(cols + 1 - r.length).fill("")])); s.setDirty(true); } };
  // A big sheet shows a page of rows at a time, so typing stays quick on a phone.
  const [from, setFrom] = useState(0);
  const PAGE = 200, pages = Math.ceil(cells.length / PAGE), first = Math.min(from, Math.max(0, pages - 1)) * PAGE;
  const excel = <OfficeButton kind="sheet" title={s.title} content={{ cells }} label={t("Download Excel (.xlsx)")} />;
  return (
    <div className="space-y-3">
      {p.canEdit ? <Bar s={s} onSave={() => s.save({ cells })} extra={<><button type="button" className="btn-secondary" onClick={addRow}>{t("Add row")}</button><button type="button" className="btn-secondary" onClick={addCol}>{t("Add column")}</button>{excel}</>} />
        : excel}
      {p.canEdit && sel && <div className="flex items-center gap-2 text-sm"><span className="font-mono">{colName(sel.c)}{sel.r + 1}</span><input aria-label={t("Cell contents")} className="input font-mono" value={cells[sel.r]?.[sel.c] ?? ""} onChange={(e) => set(sel.r, sel.c, e.target.value)} /></div>}
      {pages > 1 && <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="sheet-pages">{Array.from({ length: pages }, (_, i) => <button key={i} type="button" aria-current={i * PAGE === first ? "true" : undefined} className={i * PAGE === first ? "btn btn-sm" : "btn-secondary btn-sm"} onClick={() => setFrom(i)}>{fill(t("Rows %s to %s"), i * PAGE + 1, Math.min(cells.length, (i + 1) * PAGE))}</button>)}</div>}
      <div className="card overflow-auto p-0" data-testid="sheet">
        <table className="text-sm">
          <thead><tr><th className="w-10 border border-stone-300 bg-stone-50" />{Array.from({ length: cols }, (_, c) => <th key={c} className="min-w-24 border border-stone-300 bg-stone-50 px-1 font-mono text-xs">{colName(c)}</th>)}</tr></thead>
          <tbody>{cells.slice(first, first + PAGE).map((row, i) => { const r = first + i; return (
            <tr key={r}><td className="border border-stone-300 bg-stone-50 px-1 text-right font-mono text-xs">{r + 1}</td>
              {Array.from({ length: cols }, (_, c) => {
                const raw = row[c] ?? "", v = values[r]?.[c] ?? "", focused = sel?.r === r && sel?.c === c;
                return <td key={c} className={`border border-stone-300 p-0 ${typeof v === "number" ? "text-right" : ""}`}>
                  {p.canEdit ? <input aria-label={`${colName(c)}${r + 1}`} className="w-full bg-transparent px-1 py-0.5 outline-none focus:bg-amber-50" value={focused ? raw : display(v)} onFocus={() => setSel({ r, c })} onChange={(e) => set(r, c, e.target.value)} data-cell={`${colName(c)}${r + 1}`} />
                    : <span className="block px-1 py-0.5" data-cell={`${colName(c)}${r + 1}`}>{display(v)}</span>}
                </td>;
              })}
            </tr>
          ); })}</tbody>
        </table>
      </div>
      <p className="muted text-xs">{t("Start a cell with = for a formula, for example =SUM(B2:B30), =AVERAGE(C2:C30), =IF(D2&gt;=50,\"Pass\",\"Retake\"). Also MIN, MAX, COUNT, COUNTA, ROUND, ABS, SQRT, AND, OR, NOT, CONCAT, LEN, UPPER, LOWER.")}</p>
    </div>
  );
}

export function SlidesEditor(p: Common & { slides: Slide[] }) {
  const t = useT();
  const s = useSaver(p);
  const [slides, setSlides] = useState<Slide[]>(p.slides);
  const [at, setAt] = useState(0);
  const cur = slides[at] ?? slides[0];
  const tools = <><Link className="btn-secondary" href={`/workspace/${p.id}/present`}>{t("Present")}</Link><OfficeButton kind="slides" title={s.title} content={{ slides }} label={t("Download PowerPoint (.pptx)")} /></>;
  const update = (patch: Partial<Slide>) => { setSlides((xs) => xs.map((x, i) => (i === at ? { ...x, ...patch } : x))); s.setDirty(true); };
  const add = () => { if (slides.length < SLIDES_MAX) { setSlides((xs) => [...xs.slice(0, at + 1), { title: "New slide", points: [], layout: "points" }, ...xs.slice(at + 1)]); setAt(at + 1); s.setDirty(true); } };
  const remove = () => { if (slides.length > 1) { setSlides((xs) => xs.filter((_, i) => i !== at)); setAt(Math.max(0, at - 1)); s.setDirty(true); } };
  const move = (d: number) => { const j = at + d; if (j < 0 || j >= slides.length) return; setSlides((xs) => { const ys = [...xs]; [ys[at], ys[j]] = [ys[j], ys[at]]; return ys; }); setAt(j); s.setDirty(true); };
  return (
    <div className="space-y-3">
      {p.canEdit ? <Bar s={s} onSave={() => s.save({ slides })} extra={tools} /> : <div className="flex flex-wrap gap-2">{tools}</div>}
      <div className="grid gap-3 lg:grid-cols-[12rem_1fr]">
        <ol className="space-y-1" data-testid="slide-list">{slides.map((x, i) => <li key={i}><button type="button" onClick={() => setAt(i)} className={`w-full truncate rounded border px-2 py-1 text-left text-sm ${i === at ? "border-stone-900 font-semibold" : "border-stone-300"}`}>{i + 1}. {x.title || t("Untitled")}</button></li>)}</ol>
        <div className="space-y-2">
          <div className="card aspect-video space-y-3 p-8">
            <h2 className={cur.layout === "title" ? "pt-16 text-center text-4xl font-bold" : "text-3xl font-bold"}>{cur.title}</h2>
            {cur.layout === "points" && <ul className="list-disc space-y-1 pl-6 text-xl">{cur.points.map((pt, i) => <li key={i}>{pt}</li>)}</ul>}
          </div>
          {p.canEdit && (
            <div className="card grid gap-2">
              <label className="label" htmlFor="sl-title">{t("Title")}</label><input id="sl-title" className="input" value={cur.title} onChange={(e) => update({ title: e.target.value })} />
              <label className="label" htmlFor="sl-layout">{t("Layout")}</label>
              <select id="sl-layout" className="input" value={cur.layout} onChange={(e) => update({ layout: e.target.value === "title" ? "title" : "points" })}><option value="title">{t("Title slide")}</option><option value="points">{t("Title and points")}</option></select>
              {cur.layout === "points" && <><label className="label" htmlFor="sl-points">{t("Points, one a line")}</label><textarea id="sl-points" className="input" rows={6} value={cur.points.join("\n")} onChange={(e) => update({ points: e.target.value.split("\n") })} /></>}
              <div className="flex flex-wrap gap-2"><button type="button" className="btn-secondary" onClick={add}>{t("Add slide after")}</button><button type="button" className="btn-secondary" onClick={() => move(-1)}>{t("Move up")}</button><button type="button" className="btn-secondary" onClick={() => move(1)}>{t("Move down")}</button><button type="button" className="btn-secondary" onClick={remove}>{t("Delete slide")}</button></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function Presenter({ title, slides }: { title: string; slides: Slide[] }) {
  const t = useT();
  const [at, setAt] = useState(0);
  const cur = slides[at];
  const go = (d: number) => setAt((i) => Math.min(slides.length - 1, Math.max(0, i + d)));
  return (
    <div tabIndex={0} autoFocus onKeyDown={(e) => { if (["ArrowRight", "PageDown", " "].includes(e.key)) go(1); if (["ArrowLeft", "PageUp"].includes(e.key)) go(-1); }} className="fixed inset-0 z-50 flex flex-col bg-white p-12 text-stone-900 outline-none" onClick={() => go(1)} data-testid="presenter">
      <div className={cur.layout === "title" ? "m-auto text-center" : ""}>
        <h1 className={cur.layout === "title" ? "text-6xl font-bold" : "text-5xl font-bold"}>{cur.title}</h1>
        {cur.layout === "points" && <ul className="mt-8 list-disc space-y-3 pl-10 text-3xl">{cur.points.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      </div>
      <p className="muted mt-auto text-sm">{title} · {at + 1} of {slides.length}{" "}{t("· click, space or arrow keys ·")}{" "}<Link href="." onClick={(e) => e.stopPropagation()} className="underline">{t("Leave")}</Link></p>
    </div>
  );
}
