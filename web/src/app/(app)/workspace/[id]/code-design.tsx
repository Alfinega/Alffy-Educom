"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { runToken, sandboxDoc } from "@/lib/code-run";
import { designSvg } from "@/lib/design-svg";
import { DESIGN_PRESETS, DESIGN_SHAPES, type CodeContent, type DesignContent, type Shape, type ShapeType } from "@/lib/workspace-rules";
import { saveWorkspace } from "../actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

/* Code environment and design tool (C-EDU-085). Both save through the same version-checked save as the other Office files. */

type Common = { id: string; title: string; version: number; canEdit: boolean; ownerName: string; mine: boolean };

function useSaver(p: Common) {
  const [title, setTitle] = useState(p.title);
  const [version, setVersion] = useState(p.version);
  const [msg, setMsg] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const save = (content: unknown) => start(async () => {
    const r = await saveWorkspace(p.id, title, content, version);
    if (r?.version) { setVersion(r.version); setDirty(false); }
    setMsg(r?.error ?? r?.ok ?? null);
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

function download(name: string, type: string, body: BlobPart) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

type Line = { level: string; text: string };

export function CodeEditor(p: Common & { code: CodeContent }) {
  const t = useT();
  const s = useSaver(p);
  const [code, setCode] = useState<CodeContent>(p.code);
  const [tab, setTab] = useState<"html" | "css" | "js">(p.code.lang === "js" ? "js" : "html");
  const [run, setRun] = useState<{ doc: string; token: string } | null>(null);
  const [out, setOut] = useState<Line[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    if (!run) return;
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as { educomRun?: string; level?: string; text?: string };
      if (d?.educomRun !== run.token || d.level === "done") return;
      setOut((o) => (o.length >= 500 ? o : [...o, { level: String(d.level), text: String(d.text ?? "") }]));
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [run]);
  const set = (k: keyof CodeContent, v: string) => { setCode((c) => ({ ...c, [k]: v })); s.setDirty(true); };
  const start = () => { const token = runToken(); setOut([]); setRun({ token, doc: sandboxDoc(code, token) }); };
  const tabs = code.lang === "js" ? (["js"] as const) : (["html", "css", "js"] as const);
  const label = { html: "HTML", css: "CSS", js: "JavaScript" };
  const keyTab = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab" || e.shiftKey) return;
    e.preventDefault();
    const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd, v = t.value.slice(0, a) + "  " + t.value.slice(b);
    set(tab, v); requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = a + 2; });
  };
  return (
    <div className="space-y-3">
      {p.canEdit && <Bar s={s} onSave={() => s.save(code)} extra={
        <select aria-label={t("Language")} className="input w-auto" value={code.lang} onChange={(e) => { const lang = e.target.value === "js" ? "js" : "web"; setCode((c) => ({ ...c, lang })); if (lang === "js") setTab("js"); s.setDirty(true); }}>
          <option value="web">{t("Web page (HTML, CSS, JavaScript)")}</option><option value="js">{t("JavaScript only")}</option>
        </select>} />}
      {!p.mine && <p className="rounded border border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-700 dark:bg-amber-950">{t("Written by")}{" "}{p.ownerName}{t(". It only runs when you press Run, in a closed box that can't reach EDUCOM, your account or the internet.")}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <div role="tablist" className="flex gap-1">{tabs.map((t) => <button key={t} role="tab" type="button" aria-selected={tab === t} className={tab === t ? "btn" : "btn-secondary"} onClick={() => setTab(t)}>{label[t]}</button>)}</div>
          <textarea aria-label={label[tab]} className="input min-h-[26rem] font-mono text-sm" spellCheck={false} readOnly={!p.canEdit} value={code[tab]} onChange={(e) => set(tab, e.target.value)} onKeyDown={keyTab} data-testid={`code-${tab}`} />
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={start} data-testid="run">{t("Run")}</button>
            {run && <button type="button" className="btn-secondary" onClick={() => setRun(null)}>{t("Stop")}</button>}
            <button type="button" className="btn-secondary" onClick={() => download(`${s.title || "code"}.html`, "text/html", sandboxDoc(code, "download"))}>{t("Download")}</button>
          </div>
          {code.lang === "web" && <div className="card h-64 overflow-hidden p-0">{run ? <iframe ref={frame} title={t("Result")} className="h-full w-full bg-white" sandbox="allow-scripts" srcDoc={run.doc} /> : <p className="muted p-3 text-sm">{t("Press Run to see the page.")}</p>}</div>}
          {code.lang === "js" && run && <iframe ref={frame} title={t("JavaScript runner")} className="hidden" sandbox="allow-scripts" srcDoc={run.doc} />}
          <div className="card h-48 overflow-auto bg-stone-950 p-2 font-mono text-xs text-stone-100" aria-live="polite" data-testid="console">
            {out.length ? out.map((l, i) => <div key={i} className={l.level === "error" ? "text-red-400" : l.level === "warn" ? "text-amber-300" : ""}>{l.text}</div>) : <span className="text-stone-400">{t("Console output shows here (console.log).")}</span>}
          </div>
          <p className="muted text-xs">{t("Code runs only in your browser, in a sandbox with no network. If it gets stuck in a loop, press Stop or reload the page.")}</p>
        </div>
      </div>
    </div>
  );
}

const DEFAULTS: Record<ShapeType, Partial<Shape>> = {
  rect: { w: 240, h: 140, fill: "#93c5fd", stroke: "none", strokeWidth: 0 },
  ellipse: { w: 180, h: 180, fill: "#fca5a5", stroke: "none", strokeWidth: 0 },
  line: { w: 240, h: 0, fill: "none", stroke: "#1c1917", strokeWidth: 4 },
  text: { w: 300, h: 60, fill: "#1c1917", stroke: "none", strokeWidth: 0, text: "Your text", fontSize: 48 },
};

/** A new shape id not used yet in this design. */
const nextId = (xs: Shape[]) => `n${xs.reduce((m, x) => Math.max(m, Number(/^n(\d+)$/.exec(x.id)?.[1] ?? 0)), 0) + 1}`;

function ShapeEl({ x, selected, onDown }: { x: Shape; selected: boolean; onDown: (e: React.PointerEvent) => void }) {
  const bx = Math.min(x.x, x.x + x.w), by = Math.min(x.y, x.y + x.h), bw = Math.abs(x.w), bh = Math.abs(x.h);
  const transform = x.rotation ? `rotate(${x.rotation} ${bx + bw / 2} ${by + bh / 2})` : undefined;
  const common = { onPointerDown: onDown, transform, style: { cursor: "move" } };
  let el: React.ReactNode;
  if (x.type === "rect") el = <rect x={bx} y={by} width={bw} height={bh} fill={x.fill} stroke={x.stroke} strokeWidth={x.strokeWidth} {...common} />;
  else if (x.type === "ellipse") el = <ellipse cx={bx + bw / 2} cy={by + bh / 2} rx={bw / 2} ry={bh / 2} fill={x.fill} stroke={x.stroke} strokeWidth={x.strokeWidth} {...common} />;
  else if (x.type === "line") el = <line x1={x.x} y1={x.y} x2={x.x + x.w} y2={x.y + x.h} stroke={x.stroke === "none" ? x.fill : x.stroke} strokeWidth={Math.max(1, x.strokeWidth)} {...common} />;
  else el = <text x={x.x} y={x.y + x.fontSize} fontSize={x.fontSize} fontWeight={x.bold ? 700 : 400} fontFamily="system-ui, sans-serif" fill={x.fill === "none" ? "#000000" : x.fill} {...common}>{x.text.split("\n").map((l, i) => <tspan key={i} x={x.x} dy={i ? x.fontSize * 1.2 : 0}>{l}</tspan>)}</text>;
  return <g data-shape={x.id}>{el}{selected && <rect x={bx - 4} y={by - 4} width={bw + 8} height={Math.max(bh, x.type === "text" ? x.fontSize * 1.2 * x.text.split("\n").length : 0) + 8} fill="none" stroke="#f59e0b" strokeDasharray="6 4" strokeWidth={2} pointerEvents="none" transform={transform} />}</g>;
}

export function DesignEditor(p: Common & { design: DesignContent }) {
  const t = useT();
  const s = useSaver(p);
  const [d, setD] = useState<DesignContent>(p.design);
  const [sel, setSel] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const cur = d.shapes.find((x) => x.id === sel) ?? null;
  const change = (f: (d: DesignContent) => DesignContent) => { setD(f); s.setDirty(true); };
  const patch = (id: string, v: Partial<Shape>) => change((dd) => ({ ...dd, shapes: dd.shapes.map((x) => (x.id === id ? { ...x, ...v } : x)) }));
  const point = (e: { clientX: number; clientY: number }) => { const r = svg.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * d.width, y: ((e.clientY - r.top) / r.height) * d.height }; };
  const add = (type: ShapeType) => {
    if (d.shapes.length >= DESIGN_SHAPES) return;
    const id = nextId(d.shapes);
    change((dd) => ({ ...dd, shapes: [...dd.shapes, { id, type, x: dd.width / 2 - 120, y: dd.height / 2 - 70, w: 240, h: 140, fill: "none", stroke: "none", strokeWidth: 0, rotation: 0, text: "", fontSize: 32, bold: false, ...DEFAULTS[type] } as Shape] }));
    setSel(id);
  };
  const order = (dir: number) => { if (!cur) return; change((dd) => { const xs = [...dd.shapes], i = xs.findIndex((x) => x.id === cur.id), j = i + dir; if (j < 0 || j >= xs.length) return dd; [xs[i], xs[j]] = [xs[j], xs[i]]; return { ...dd, shapes: xs }; }); };
  const remove = () => { if (!cur) return; change((dd) => ({ ...dd, shapes: dd.shapes.filter((x) => x.id !== cur.id) })); setSel(null); };
  const copy = () => { if (!cur || d.shapes.length >= DESIGN_SHAPES) return; const id = nextId(d.shapes); change((dd) => ({ ...dd, shapes: [...dd.shapes, { ...cur, id, x: cur.x + 20, y: cur.y + 20 }] })); setSel(id); };
  const png = () => {
    const img = new Image(), url = URL.createObjectURL(new Blob([designSvg(d)], { type: "image/svg+xml" }));
    img.onload = () => { const c = document.createElement("canvas"); c.width = d.width; c.height = d.height; c.getContext("2d")!.drawImage(img, 0, 0); URL.revokeObjectURL(url); c.toBlob((b) => b && download(`${s.title || "design"}.png`, "image/png", b)); };
    img.src = url;
  };
  const num = (k: keyof Shape, label: string, step = 1) => cur && <label className="text-xs">{label}<input type="number" step={step} className="input" value={Math.round(Number(cur[k]) * 10) / 10} onChange={(e) => patch(cur.id, { [k]: Number(e.target.value) })} /></label>;
  const colour = (k: "fill" | "stroke", label: string) => cur && <label className="text-xs">{label}<span className="flex items-center gap-1"><input type="color" className="h-9 w-10" value={cur[k] === "none" ? "#ffffff" : cur[k].length === 4 ? `#${[...cur[k].slice(1)].map((c) => c + c).join("")}` : cur[k]} onChange={(e) => patch(cur.id, { [k]: e.target.value })} /><button type="button" className="text-xs underline" onClick={() => patch(cur.id, { [k]: "none" })}>none</button></span></label>;
  return (
    <div className="space-y-3">
      {p.canEdit ? <Bar s={s} onSave={() => s.save(d)} extra={<><button type="button" className="btn-secondary" onClick={() => download(`${s.title || "design"}.svg`, "image/svg+xml", designSvg(d))}>{t("Download SVG")}</button><button type="button" className="btn-secondary" onClick={png}>{t("Download PNG")}</button></>} />
        : <div className="flex gap-2"><button type="button" className="btn-secondary" onClick={() => download(`${s.title || "design"}.svg`, "image/svg+xml", designSvg(d))}>{t("Download SVG")}</button><button type="button" className="btn-secondary" onClick={png}>{t("Download PNG")}</button></div>}
      {p.canEdit && <div className="flex flex-wrap items-end gap-2">
        {(["rect", "ellipse", "line", "text"] as const).map((t) => <button key={t} type="button" className="btn-secondary" onClick={() => add(t)} data-testid={`add-${t}`}>{{ rect: "Rectangle", ellipse: "Circle", line: "Line", text: "Text" }[t]}</button>)}
        <label className="text-xs">{t("Canvas")}<select className="input" value={DESIGN_PRESETS.find((x) => x.width === d.width && x.height === d.height)?.key ?? ""} onChange={(e) => { const x = DESIGN_PRESETS.find((y) => y.key === e.target.value); if (x) change((dd) => ({ ...dd, width: x.width, height: x.height })); }}><option value="">{d.width} × {d.height}</option>{DESIGN_PRESETS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>
        <label className="text-xs">{t("Background")}<input type="color" className="h-9 w-12" value={d.background.length === 7 ? d.background : "#ffffff"} onChange={(e) => change((dd) => ({ ...dd, background: e.target.value }))} /></label>
      </div>}
      <div className="grid gap-3 lg:grid-cols-[1fr_16rem]">
        <div className="card overflow-auto bg-stone-100 p-2 dark:bg-stone-900" tabIndex={0} onKeyDown={(e) => {
          if (!p.canEdit || !cur) return;
          const step = e.shiftKey ? 10 : 1, mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
          if (mv[e.key]) { e.preventDefault(); patch(cur.id, { x: cur.x + mv[e.key][0], y: cur.y + mv[e.key][1] }); }
          if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); }
        }}>
          <svg ref={svg} viewBox={`0 0 ${d.width} ${d.height}`} className="mx-auto block max-h-[75vh] w-full bg-white shadow" style={{ aspectRatio: `${d.width} / ${d.height}` }} data-testid="design-canvas"
            onPointerMove={(e) => { const g = drag.current; if (!g) return; const pt = point(e); patch(g.id, { x: pt.x - g.dx, y: pt.y - g.dy }); }}
            onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
            onPointerDown={(e) => { if (e.target === svg.current || (e.target as Element).getAttribute("data-bg")) setSel(null); }}>
            <rect width={d.width} height={d.height} fill={d.background} data-bg="1" />
            {d.shapes.map((x) => <ShapeEl key={x.id} x={x} selected={x.id === sel} onDown={(e) => { e.stopPropagation(); setSel(x.id); if (!p.canEdit) return; const pt = point(e); drag.current = { id: x.id, dx: pt.x - x.x, dy: pt.y - x.y }; (e.target as Element).setPointerCapture?.(e.pointerId); }} />)}
          </svg>
        </div>
        {p.canEdit && <div className="card space-y-2 text-sm">
          {cur ? <>
            <p className="font-semibold">{{ rect: "Rectangle", ellipse: "Circle", line: "Line", text: "Text" }[cur.type]}</p>
            {cur.type === "text" && <><label className="text-xs">{t("Words")}<textarea className="input" rows={3} value={cur.text} onChange={(e) => patch(cur.id, { text: e.target.value })} /></label><div className="grid grid-cols-2 gap-2">{num("fontSize", "Size")}<label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={cur.bold} onChange={(e) => patch(cur.id, { bold: e.target.checked })} />{t("Bold")}</label></div></>}
            <div className="grid grid-cols-2 gap-2">{num("x", "Left")}{num("y", "Top")}{num("w", "Width")}{num("h", "Height")}{num("rotation", "Turn (°)")}{num("strokeWidth", "Outline width")}</div>
            <div className="grid grid-cols-2 gap-2">{colour("fill", cur.type === "text" ? "Colour" : "Fill")}{colour("stroke", "Outline")}</div>
            <div className="flex flex-wrap gap-1"><button type="button" className="btn-secondary" onClick={() => order(1)}>{t("Bring forward")}</button><button type="button" className="btn-secondary" onClick={() => order(-1)}>{t("Send back")}</button><button type="button" className="btn-secondary" onClick={copy}>{t("Copy")}</button><button type="button" className="btn-secondary" onClick={remove}>{t("Delete")}</button></div>
          </> : <p className="muted">{t("Pick a shape to change it, or add one above. Drag to move; arrow keys nudge (hold Shift for 10).")}</p>}
          <p className="muted text-xs">{d.shapes.length} of {DESIGN_SHAPES} shapes</p>
        </div>}
      </div>
    </div>
  );
}
