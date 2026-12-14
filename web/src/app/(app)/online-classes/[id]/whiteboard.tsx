"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export type Stroke = { kind: "pen" | "clear" | "undo" | "redo"; color?: string; width?: number; points?: number[] };

/**
 * The board is a log: pen strokes, clears, undos and redos, in order. Everyone replays the same log, so an undo
 * by the teacher takes the same thing off every screen. Undo takes back the last stroke or clear; a new stroke
 * or clear after an undo drops what could have been redone.
 */
export function replay(log: Stroke[]) {
  const done: Stroke[] = [], undone: Stroke[] = [];
  for (const s of log) {
    if (s.kind === "undo") { const a = done.pop(); if (a) undone.push(a); }
    else if (s.kind === "redo") { const a = undone.pop(); if (a) done.push(a); }
    else { done.push(s); undone.length = 0; }
  }
  let from = 0;
  for (let i = done.length - 1; i >= 0; i--) if (done[i].kind === "clear") { from = i + 1; break; }
  return { strokes: done.slice(from).filter((x) => x.kind === "pen"), canUndo: done.length > 0, canRedo: undone.length > 0 };
}

const COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#d97706"];
const ERASER = "#ffffff";
// Zoom goes as far as anyone will want either way: a hundred thousand times closer, or ten thousand times further.
const MAX_ZOOM = 1e5;
const MIN_ZOOM = 1e-4;
const SIZES = [1, 2, 3, 5, 8, 12, 18, 24];

/**
 * The board has no edges. Positions are in board units: the first screenful (16:9) runs from 0 to 1 across and
 * down, and drawing can go anywhere beyond it. A view is the zoom (1 = that first screenful fills the board) and
 * the board point at the top left of the screen.
 */
type View = { z: number; x: number; y: number };
type Box = { x0: number; y0: number; x1: number; y1: number };

/** The drawn area, together with the first screenful, plus a margin to keep drawing into. */
function extentOf(strokes: Stroke[]): Box {
  const b: Box = { x0: 0, y0: 0, x1: 1, y1: 1 };
  for (const s of strokes) {
    const p = s.points ?? [];
    for (let i = 0; i + 1 < p.length; i += 2) {
      if (p[i] < b.x0) b.x0 = p[i]; if (p[i] > b.x1) b.x1 = p[i];
      if (p[i + 1] < b.y0) b.y0 = p[i + 1]; if (p[i + 1] > b.y1) b.y1 = p[i + 1];
    }
  }
  return b;
}
/** Zoom as a short percentage: 0.05%, 250%, 1.2M%. */
const pct = (z: number) => `${(z * 100).toLocaleString("en", { notation: "compact", maximumSignificantDigits: z * 100 < 1 ? 1 : 3 })}%`;
const pad = (b: Box, m: number): Box => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
/** The zoom at which the whole drawing fits on screen. */
const fitZoom = (b: Box) => Math.min(1, 1 / (b.x1 - b.x0), 1 / (b.y1 - b.y0));

/**
 * A shared whiteboard with no edges. Only the teacher draws; everyone can zoom (pinch, Ctrl + scroll, the
 * slider, the buttons, or double tap / double click) and move around (scrollbars, scroll, two fingers, or the
 * hand tool; students can drag with one finger). The board is always white, whatever the theme; the toolbar
 * follows the light or dark theme. Strokes are a few numbers each, so a whole lesson's drawing is small.
 */
export function Whiteboard({ strokes, canDraw, onStroke, onClear, onUndo, onRedo, canUndo = false, canRedo = false, children }: {
  strokes: Stroke[]; canDraw: boolean; onStroke(s: Stroke): void; onClear(): void;
  onUndo?(): void; onRedo?(): void; canUndo?: boolean; canRedo?: boolean; children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<number[] | null>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(3);
  const [hand, setHand] = useState(!canDraw);
  const [sizeOpen, setSizeOpen] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setViewState] = useState<View>({ z: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; mid: { x: number; y: number }; view: View } | null>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  const drawn = useMemo(() => extentOf(strokes), [strokes]);
  const room = useMemo(() => pad(drawn, 0.5), [drawn]); // where the view may go: the drawing plus half a screen
  const minZ = MIN_ZOOM;

  /** Every view change goes through here: zoom within range, and never wander off far from the drawing. */
  const setView = useCallback((next: View | ((v: View) => View)) => {
    setViewState((v) => {
      const n = typeof next === "function" ? next(v) : next;
      const z = Math.min(MAX_ZOOM, Math.max(minZ, n.z));
      const span = 1 / z;
      const x = Math.min(room.x1 + span / 2, Math.max(room.x0 - span * 1.5, n.x));
      const y = Math.min(room.y1 + span / 2, Math.max(room.y0 - span * 1.5, n.y));
      const out = { z, x, y };
      viewRef.current = out;
      return out;
    });
  }, [minZ, room]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /**
   * Draws one stroke. Points are turned into screen pixels here, in full precision, rather than by a canvas
   * transform, which would blur and shake lines when zoomed very far in.
   */
  const draw = (ctx: CanvasRenderingContext2D, st: Stroke, w: number, h: number, v: View) => {
    const p = st.points ?? [];
    if (p.length < 2) return;
    const X = (n: number) => (n - v.x) * w * v.z, Y = (n: number) => (n - v.y) * h * v.z;
    ctx.strokeStyle = st.color ?? "#111827";
    ctx.lineWidth = Math.max(0.5, ((st.width ?? 3) * w * v.z) / 800);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(X(p[0]), Y(p[1]));
    if (p.length === 2) ctx.lineTo(X(p[0]) + 0.1, Y(p[1]));
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(X(p[i]), Y(p[i + 1]));
    ctx.stroke();
  };

  const pixels = (ctx: CanvasRenderingContext2D) => {
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr; c.height = size.h * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    pixels(ctx);
    // A faint dot grid that keeps about ten dots across at any zoom, so moving around still shows movement.
    const span = 1 / view.z;
    const step = Math.pow(10, Math.floor(Math.log10(span / 4))) * (span / Math.pow(10, Math.floor(Math.log10(span / 4))) > 20 ? 2 : 1);
    ctx.fillStyle = "#e7e5e4";
    for (let gx = Math.floor(view.x / step) * step; gx < view.x + span; gx += step)
      for (let gy = Math.floor(view.y / step) * step; gy < view.y + span; gy += step)
        ctx.fillRect((gx - view.x) * size.w * view.z - 1.2, (gy - view.y) * size.h * view.z - 1.2, 2.4, 2.4);
    for (const st of strokes) if (st.kind === "pen") draw(ctx, st, size.w, size.h, view);
  }, [strokes, size, view]);

  /** Board point under a screen point. */
  const boardAt = (clientX: number, clientY: number, v = viewRef.current) => {
    const r = canvas.current!.getBoundingClientRect();
    return [v.x + (clientX - r.left) / r.width / v.z, v.y + (clientY - r.top) / r.height / v.z];
  };

  /** Zoom to z, keeping the board point under (cx, cy), or the middle of the screen, where it is. */
  const zoomTo = (z: number, cx?: number, cy?: number) => {
    const r = canvas.current?.getBoundingClientRect();
    if (!r) return;
    const fx = cx == null ? 0.5 : (cx - r.left) / r.width, fy = cy == null ? 0.5 : (cy - r.top) / r.height;
    setView((v) => {
      const nz = Math.min(MAX_ZOOM, Math.max(minZ, z));
      const bx = v.x + fx / v.z, by = v.y + fy / v.z;
      return { z: nz, x: bx - fx / nz, y: by - fy / nz };
    });
  };
  /** Show the whole drawing. */
  const fit = () => {
    const b = pad(drawn, 0.03);
    const z = Math.min(MAX_ZOOM, fitZoom(b));
    setView({ z, x: (b.x0 + b.x1) / 2 - 0.5 / z, y: (b.y0 + b.y1) / 2 - 0.5 / z });
  };
  const fitZ = Math.min(MAX_ZOOM, fitZoom(pad(drawn, 0.03)));
  /** Double tap or double click: close up on that spot, or back to the whole drawing. */
  const toggleZoom = (cx: number, cy: number) => (viewRef.current.z > fitZ * 1.2 ? fit() : zoomTo(Math.max(2, fitZ * 2.5), cx, cy));

  const startGesture = () => {
    const pts = [...touches.current.values()];
    if (pts.length < 2) { gesture.current = null; return; }
    const [a, b] = pts;
    gesture.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: viewRef.current };
  };

  const down = (e: React.PointerEvent) => {
    canvas.current!.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size >= 2) {
      // A second finger: drop the half-drawn line and pinch or move instead.
      live.current = null; drag.current = null;
      startGesture();
      return;
    }
    if (canDraw && !hand && e.button === 0) { live.current = boardAt(e.clientX, e.clientY); return; }
    drag.current = { x: e.clientX, y: e.clientY, view: viewRef.current, moved: false };
  };

  const move = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g && touches.current.size >= 2) {
      const [a, b] = [...touches.current.values()];
      const r = canvas.current!.getBoundingClientRect();
      const z = Math.min(MAX_ZOOM, Math.max(minZ, g.view.z * (Math.hypot(a.x - b.x, a.y - b.y) / (g.dist || 1))));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // The board point that was under the fingers stays under them.
      const bx = g.view.x + (g.mid.x - r.left) / r.width / g.view.z, by = g.view.y + (g.mid.y - r.top) / r.height / g.view.z;
      setView({ z, x: bx - (mid.x - r.left) / r.width / z, y: by - (mid.y - r.top) / r.height / z });
      return;
    }
    const d = drag.current;
    if (d) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) d.moved = true;
      const r = canvas.current!.getBoundingClientRect();
      setView({ z: d.view.z, x: d.view.x - (e.clientX - d.x) / r.width / d.view.z, y: d.view.y - (e.clientY - d.y) / r.height / d.view.z });
      return;
    }
    if (!live.current) return;
    const [x, y] = boardAt(e.clientX, e.clientY), p = live.current;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 0.003 / viewRef.current.z) return; // keep strokes small
    p.push(x, y);
    const ctx = canvas.current!.getContext("2d")!;
    pixels(ctx);
    draw(ctx, { kind: "pen", color, width: penWidth(), points: p.slice(-4) }, size.w, size.h, viewRef.current);
  };

  // The pen looks the same thickness on screen at any zoom.
  const penWidth = () => {
    const w = color === ERASER ? Math.min(60, width * 4) : width;
    return Number((w / viewRef.current.z).toPrecision(3));
  };

  const up = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (touches.current.size >= 2) { startGesture(); return; }
    const wasGesture = !!gesture.current;
    gesture.current = null;
    const d = drag.current;
    drag.current = null;
    // A tap (not a drag) while moving around: two taps close together toggle the zoom.
    if (d && !d.moved && !wasGesture && e.type === "pointerup") {
      const now = performance.now(), t = lastTap.current;
      if (t && now - t.t < 350 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 30) { lastTap.current = null; toggleZoom(e.clientX, e.clientY); }
      else lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    }
    const p = live.current;
    live.current = null;
    if (p && p.length >= 2 && p.length <= 4000) {
      // Keep only as many decimals as the zoom needs (about half a pixel), so strokes stay small to send.
      const q = Math.pow(10, Math.min(12, Math.ceil(Math.log10(4000 * viewRef.current.z))));
      onStroke({ kind: "pen", color, width: penWidth(), points: p.map((n) => Math.round(n * q) / q) });
    }
  };

  // Mouse wheel and trackpad: Ctrl + scroll (or a trackpad pinch) zooms; scroll and Shift + scroll move.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { zoomTo(viewRef.current.z * Math.exp(-e.deltaY / 200), e.clientX, e.clientY); return; }
      const r = c.getBoundingClientRect(), v = viewRef.current;
      const dx = e.shiftKey ? e.deltaY : e.deltaX, dy = e.shiftKey ? 0 : e.deltaY;
      setView({ z: v.z, x: v.x + dx / r.width / v.z, y: v.y + dy / r.height / v.z });
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  });

  // Ctrl/⌘ + Z undoes; Ctrl/⌘ + Shift + Z or Ctrl + Y redoes. Not while typing in the chat.
  useEffect(() => {
    if (!canDraw) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!(e.ctrlKey || e.metaKey) || e.altKey || t?.closest("input, textarea, select, [contenteditable=true]")) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { if (canUndo) { e.preventDefault(); onUndo?.(); } }
      else if ((k === "z" && e.shiftKey) || k === "y") { if (canRedo) { e.preventDefault(); onRedo?.(); } }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [canDraw, canUndo, canRedo, onUndo, onRedo]);

  // Scrollbars: the track is everything the view may reach, the thumb is the part on screen.
  const span = 1 / view.z;
  const sx = { lo: Math.min(room.x0, view.x), hi: Math.max(room.x1, view.x + span) };
  const sy = { lo: Math.min(room.y0, view.y), hi: Math.max(room.y1, view.y + span) };
  const thumb = (lo: number, hi: number, at: number) => ({ start: ((at - lo) / (hi - lo)) * 100, len: Math.min(100, (span / (hi - lo)) * 100) });
  const tx = thumb(sx.lo, sx.hi, view.x), ty = thumb(sy.lo, sy.hi, view.y);
  function scrollDrag(axis: "x" | "y", e: React.PointerEvent<HTMLDivElement>) {
    const track = e.currentTarget.getBoundingClientRect();
    const range = axis === "x" ? sx : sy, len = axis === "x" ? track.width : track.height;
    const start = axis === "x" ? e.clientX : e.clientY, from = viewRef.current;
    const onThumb = (e.target as HTMLElement).dataset.thumb === axis;
    if (!onThumb) {
      // A click on the track jumps there.
      const f = (start - (axis === "x" ? track.left : track.top)) / len;
      const to = range.lo + f * (range.hi - range.lo) - span / 2;
      setView(axis === "x" ? { ...from, x: to } : { ...from, y: to });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const moveTo = (ev: PointerEvent) => {
      const d = (((axis === "x" ? ev.clientX : ev.clientY) - start) / len) * (range.hi - range.lo);
      setView(axis === "x" ? { ...from, x: from.x + d } : { ...from, y: from.y + d });
    };
    const el = e.currentTarget;
    const stop = () => { el.removeEventListener("pointermove", moveTo); el.removeEventListener("pointerup", stop); el.removeEventListener("pointercancel", stop); };
    el.addEventListener("pointermove", moveTo); el.addEventListener("pointerup", stop); el.addEventListener("pointercancel", stop);
  };

  // The slider runs from the whole drawing to close up, on a log scale.
  // The slider covers the drawing's own range (from well beyond the whole drawing to very close up); the
  // buttons, pinch and scroll keep going past both ends.
  const sMin = Math.max(MIN_ZOOM, Math.min(view.z, fitZ / 20)), sMax = Math.min(MAX_ZOOM, Math.max(view.z, fitZ * 2000));
  const logMin = Math.log(sMin), logMax = Math.log(sMax);
  const slider = Math.round(((Math.log(view.z) - logMin) / (logMax - logMin)) * 100);
  const tool = "inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm";
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200">
      {/* The toolbar follows the theme; only the board stays white. */}
      <div className="flex flex-wrap items-center gap-1 border-b border-stone-200 bg-white px-2 py-1 text-ink" data-testid="board-toolbar">
        {canDraw && (
          <>
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Pen colour ${c}`} aria-pressed={!hand && color === c} onClick={() => { setColor(c); setHand(false); }}
                className={`h-7 w-7 rounded-full border-2 ${!hand && color === c ? "border-brand-500 ring-2 ring-brand-500/40" : "border-stone-300"}`} style={{ background: c }} />
            ))}
            <button type="button" aria-pressed={!hand && color === ERASER} onClick={() => { setColor(ERASER); setHand(false); }} className={`${tool} ${!hand && color === ERASER ? "bg-stone-200" : "hover:bg-stone-100"}`}>Eraser</button>
            <span className="relative">
              <button type="button" onClick={() => setSizeOpen((o) => !o)} aria-expanded={sizeOpen} aria-label={`Pen size ${width}`} title="Pen size" data-testid="board-size"
                className={`${tool} gap-1.5 ${sizeOpen ? "bg-stone-200" : "hover:bg-stone-100"}`}>
                <span className="inline-block rounded-full" style={{ width: Math.min(18, width + 2), height: Math.min(18, width + 2), background: color === ERASER ? "#a8a29e" : color }} />
                <span className="text-xs tabular-nums">{width}</span>
              </button>
              {sizeOpen && (
                <span className="absolute left-0 top-9 z-20 flex w-56 flex-col gap-2 rounded-lg border border-stone-200 bg-white p-2 shadow-lg" data-testid="board-size-panel">
                  <span className="flex flex-wrap items-center gap-1">
                    {SIZES.map((w) => (
                      <button key={w} type="button" aria-label={`Size ${w}`} aria-pressed={width === w} onClick={() => { setWidth(w); setSizeOpen(false); }}
                        className={`flex h-8 w-8 items-center justify-center rounded-md ${width === w ? "bg-stone-200" : "hover:bg-stone-100"}`}>
                        <span className="inline-block rounded-full" style={{ width: Math.min(24, w + 1), height: Math.min(24, w + 1), background: "currentColor" }} />
                      </button>
                    ))}
                  </span>
                  <label className="flex items-center gap-2 text-xs">
                    Size
                    <input type="range" min={1} max={40} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="flex-1 accent-brand-600" aria-label="Pen size" />
                    <span className="w-6 text-right tabular-nums">{width}</span>
                  </label>
                </span>
              )}
            </span>
            <button type="button" aria-pressed={hand} onClick={() => setHand((h) => !h)} className={`${tool} ${hand ? "bg-stone-200" : "hover:bg-stone-100"}`} title="Move around the board; double tap to zoom">✋ Move</button>
            <button type="button" onClick={onUndo} disabled={!canUndo} className={`${tool} hover:bg-stone-100 disabled:opacity-40`} aria-label="Undo" title="Undo (Ctrl+Z)" data-testid="board-undo">↶</button>
            <button type="button" onClick={onRedo} disabled={!canRedo} className={`${tool} hover:bg-stone-100 disabled:opacity-40`} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" data-testid="board-redo">↷</button>
            <button type="button" onClick={onClear} className={`${tool} text-red-700 hover:bg-stone-100`}>Clear</button>
          </>
        )}
        <span className="ml-auto inline-flex items-center gap-1" role="group" aria-label="Zoom">
          <button type="button" onClick={() => zoomTo(view.z / 1.25)} disabled={view.z <= minZ * 1.001} className={`${tool} hover:bg-stone-100 disabled:opacity-40`} aria-label="Zoom out">−</button>
          <input type="range" min={0} max={100} value={slider} aria-label="Zoom" className="w-20 accent-brand-600 sm:w-28"
            onChange={(e) => zoomTo(Math.exp(logMin + (Number(e.target.value) / 100) * (logMax - logMin)))} />
          <button type="button" onClick={() => zoomTo(view.z * 1.25)} disabled={view.z >= MAX_ZOOM} className={`${tool} hover:bg-stone-100 disabled:opacity-40`} aria-label="Zoom in">+</button>
          <span className="w-14 text-right text-xs tabular-nums" data-testid="board-zoom">{pct(view.z)}</span>
          <button type="button" onClick={fit} className={`${tool} text-xs hover:bg-stone-100`} title="Show the whole drawing">Fit</button>
        </span>
      </div>
      {/* 16:9 on every screen, so a drawing lands in the same place for everyone. */}
      <div ref={box} className="relative w-full" style={{ background: "#ffffff", aspectRatio: "16 / 9" }}>
        <canvas ref={canvas} className={`absolute inset-0 h-full w-full touch-none ${canDraw && !hand ? "cursor-crosshair" : "cursor-grab"}`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onDoubleClick={(e) => { if (!canDraw || hand) toggleZoom(e.clientX, e.clientY); }}
          aria-label="Whiteboard" role="img" />
        {/* Scrollbars */}
        <div className="absolute bottom-0 left-0 right-3 h-3 touch-none" onPointerDown={(e) => scrollDrag("x", e)} data-testid="board-scroll-x" aria-hidden>
          <div className="absolute inset-x-1 bottom-1 top-1 rounded-full" style={{ background: "rgb(0 0 0 / 0.06)" }}>
            <div data-thumb="x" className="absolute inset-y-0 cursor-grab rounded-full" style={{ left: `${tx.start}%`, width: `${Math.max(6, tx.len)}%`, background: "rgb(0 0 0 / 0.35)" }} />
          </div>
        </div>
        <div className="absolute bottom-3 right-0 top-0 w-3 touch-none" onPointerDown={(e) => scrollDrag("y", e)} data-testid="board-scroll-y" aria-hidden>
          <div className="absolute inset-y-1 left-1 right-1 rounded-full" style={{ background: "rgb(0 0 0 / 0.06)" }}>
            <div data-thumb="y" className="absolute inset-x-0 cursor-grab rounded-full" style={{ top: `${ty.start}%`, height: `${Math.max(6, ty.len)}%`, background: "rgb(0 0 0 / 0.35)" }} />
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
