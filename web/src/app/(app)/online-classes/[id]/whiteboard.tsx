"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  LABELS, LINE_GAP, NEW_GRAPH, SHAPES, TEXT_FONT, compile, textSize, drawItem, extentOf, graphAt, handleAt, handles, niceStep, norm, pick, resize, sx as toSx, sy as toSy,
  type Box, type Graph, type Item, type Rect, type Screen, type Shape, type ShapeKind, type Stroke, type View,
} from "./board-model";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

export { replay, type Stroke } from "./board-model";

const COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#d97706"];
const ERASER = "#ffffff";
// Zoom goes as far as anyone will want either way: a hundred thousand times closer, or ten thousand times further.
const MAX_ZOOM = 1e5;
const MIN_ZOOM = 1e-4;
const SIZES = [1, 2, 3, 5, 8, 12, 18, 24];
const HANDLE = "#0284c7";

type Tool = "pen" | "eraser" | "select" | "hand" | "points" | ShapeKind;
/** What the pointer is doing right now. */
type Act =
  | { k: "pen"; pts: number[] }
  | { k: "pan"; x: number; y: number; view: View; moved: boolean }
  | { k: "make"; shape: ShapeKind; x: number; y: number; at: [number, number] }
  | { k: "move"; it: Shape; at: [number, number]; x: number; y: number; moved: boolean }
  | { k: "resize"; it: Shape; h: [number, number] };

/** Zoom as a short percentage: 0.05%, 250%, 1.2M%. */
const pct = (z: number) => `${(z * 100).toLocaleString("en", { notation: "compact", maximumSignificantDigits: z * 100 < 1 ? 1 : 3 })}%`;
const pad = (b: Rect, m: number): Rect => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
/** The zoom at which the whole drawing fits on screen. */
const fitZoom = (b: Rect) => Math.min(1, 1 / (b.x1 - b.x0), 1 / (b.y1 - b.y0));
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
/** Keep only as many decimals as the zoom needs (about half a pixel), so steps stay small to send. */
const trim = (n: number, z: number) => { const q = Math.pow(10, Math.min(12, Math.ceil(Math.log10(4000 * z)))); return Math.round(n * q) / q; };

/**
 * A shared whiteboard with no edges. Only the teacher draws: pen, eraser, shapes (line, arrow, rectangle,
 * circle, triangle) and graphs, which stay movable and resizable with the Select tool. Everyone can zoom
 * (pinch, Ctrl + scroll, the slider, the buttons, or double tap / double click) and move around (scrollbars,
 * scroll, two fingers, or the hand tool; students drag with one finger). The board is always white, whatever
 * the theme; the toolbar follows the light or dark theme. Each step is a few numbers, so a lesson stays small.
 */
export function Whiteboard({ items, canDraw, canUndo = false, canRedo = false, onStep, children }: {
  items: Item[]; canDraw: boolean; canUndo?: boolean; canRedo?: boolean; onStep(s: Stroke): void; children?: ReactNode;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(3);
  const [tool, setTool] = useState<Tool>(canDraw ? "pen" : "hand");
  const [menu, setMenu] = useState<"size" | "shapes" | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ oid: string; box: Box } | null>(null); // a shape being moved or resized
  const [preview, setPreview] = useState<Shape | null>(null); // a shape being drawn
  // Words being typed onto the board: where (board point and screen pixels), at what size, and which text box
  // is being changed, if any.
  const [typing, setTyping] = useState<{ at: [number, number]; x: number; y: number; px: number; value: string; oid?: string } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setViewState] = useState<View>({ z: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; mid: { x: number; y: number }; view: View } | null>(null);
  const act = useRef<Act | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  const drawn = useMemo(() => extentOf(items), [items]);
  const room = useMemo(() => pad(drawn, 0.5), [drawn]); // where the view may go: the drawing plus some
  const sel = useMemo(() => (selected ? (items.find((i) => i.type === "shape" && i.oid === selected) as Shape | undefined) ?? null : null), [items, selected]);

  /** Every view change goes through here: zoom within range, and never wander off far from the drawing. */
  const setView = useCallback((next: View | ((v: View) => View)) => {
    setViewState((v) => {
      const n = typeof next === "function" ? next(v) : next;
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, n.z));
      const span = 1 / z;
      const x = Math.min(room.x1 + span / 2, Math.max(room.x0 - span * 1.5, n.x));
      const y = Math.min(room.y1 + span / 2, Math.max(room.y0 - span * 1.5, n.y));
      const out = { z, x, y };
      viewRef.current = out;
      return out;
    });
  }, [room]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const screen = (v = viewRef.current): Screen => ({ w: size.w, h: size.h, v });
  const pixels = (ctx: CanvasRenderingContext2D) => { const dpr = window.devicePixelRatio || 1; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };

  useEffect(() => {
    const c = canvas.current;
    if (!c || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr; c.height = size.h * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    pixels(ctx);
    const s: Screen = { w: size.w, h: size.h, v: view };
    // A faint dot grid that keeps about ten dots across at any zoom, so moving around still shows movement.
    const span = 1 / view.z, step = niceStep(span, 12);
    ctx.fillStyle = "#e7e5e4";
    for (let gx = Math.floor(view.x / step) * step; gx < view.x + span; gx += step)
      for (let gy = Math.floor(view.y / step) * step; gy < view.y + span; gy += step) ctx.fillRect(toSx(s, gx) - 1.2, toSy(s, gy) - 1.2, 2.4, 2.4);
    for (const it of items) drawItem(ctx, ghost && it.type === "shape" && it.oid === ghost.oid ? { ...it, box: ghost.box } : it, s);
    if (preview) drawItem(ctx, preview, s);
    // The selected shape: a dashed outline and handles to resize it.
    if (sel && canDraw && (tool === "select" || tool === "points")) {
      const it = ghost && ghost.oid === sel.oid ? { ...sel, box: ghost.box } : sel;
      ctx.setLineDash([5, 4]); ctx.strokeStyle = HANDLE; ctx.lineWidth = 1;
      const r = norm(it.box);
      if (it.shape !== "line" && it.shape !== "arrow") ctx.strokeRect(toSx(s, r.x0) - 4, toSy(s, r.y0) - 4, toSx(s, r.x1) - toSx(s, r.x0) + 8, toSy(s, r.y1) - toSy(s, r.y0) + 8);
      ctx.setLineDash([]);
      if (tool === "select") for (const h of handles(it)) {
        const [hx, hy] = handleAt(it, s, h);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(hx - 6, hy - 6, 12, 12);
        ctx.strokeStyle = HANDLE; ctx.lineWidth = 2; ctx.strokeRect(hx - 6, hy - 6, 12, 12);
      }
    }
  }, [items, size, view, ghost, preview, sel, tool, canDraw]);

  /** Canvas point (pixels from its top left) and board point under a screen point. */
  const local = (clientX: number, clientY: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return [clientX - r.left, clientY - r.top] as const;
  };
  const boardAt = (clientX: number, clientY: number, v = viewRef.current): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [v.x + (clientX - r.left) / r.width / v.z, v.y + (clientY - r.top) / r.height / v.z];
  };

  /** Zoom to z, keeping the board point under (cx, cy), or the middle of the screen, where it is. */
  const zoomTo = (z: number, cx?: number, cy?: number) => {
    const r = canvas.current?.getBoundingClientRect();
    if (!r) return;
    const fx = cx == null ? 0.5 : (cx - r.left) / r.width, fy = cy == null ? 0.5 : (cy - r.top) / r.height;
    setView((v) => {
      const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
      const bx = v.x + fx / v.z, by = v.y + fy / v.z;
      return { z: nz, x: bx - fx / nz, y: by - fy / nz };
    });
  };
  /** Show the whole drawing. */
  const fitZ = Math.min(MAX_ZOOM, fitZoom(pad(drawn, 0.03)));
  const fit = () => {
    const b = pad(drawn, 0.03);
    setView({ z: fitZ, x: (b.x0 + b.x1) / 2 - 0.5 / fitZ, y: (b.y0 + b.y1) / 2 - 0.5 / fitZ });
  };
  /** Double tap or double click: close up on that spot, or back to the whole drawing. */
  const toggleZoom = (cx: number, cy: number) => (viewRef.current.z > fitZ * 1.2 ? fit() : zoomTo(Math.max(2, fitZ * 2.5), cx, cy));

  const startGesture = () => {
    const pts = [...touches.current.values()];
    if (pts.length < 2) { gesture.current = null; return; }
    const [a, b] = pts;
    gesture.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: viewRef.current };
  };

  /** Lines look the same thickness on screen at any zoom. */
  const lineFor = (w: number) => Number((w / viewRef.current.z).toPrecision(3));
  const edit = (it: Shape, patch: Partial<Pick<Stroke, "box" | "graph" | "color" | "width" | "z">>) => onStep({ kind: "edit", oid: it.oid, ...patch });
  const trimBox = (b: Box): Box => b.map((n) => trim(n, viewRef.current.z)) as Box;

  /** Saves the words being typed: a new text box, or new words for one already on the board. */
  const commitText = () => {
    const t = typing;
    setTyping(null);
    if (!t) return;
    const value = t.value.replace(/\s+$/, "");
    if (!value.trim()) return;
    const v = viewRef.current, sz = textSize(value, t.px);
    const box = trimBox([t.at[0], t.at[1], t.at[0] + sz.w / (size.w * v.z), t.at[1] + sz.h / (size.h * v.z)]);
    if (t.oid) { onStep({ kind: "edit", oid: t.oid, text: value, box }); return; }
    const oid = newId();
    onStep({ kind: "shape", oid, shape: "text", color, width: lineFor(width), box, text: value });
    setSelected(oid); setTool("select");
  };
  /** Opens a text box already on the board for typing, at the size it is shown. */
  const editText = (it: Shape) => {
    const s = screen(), r = norm(it.box), lines = (it.text ?? "").split("\n").length;
    const px = (toSy(s, r.y1) - toSy(s, r.y0)) / (lines * LINE_GAP);
    setTyping({ at: [r.x0, r.y0], x: toSx(s, r.x0), y: toSy(s, r.y0), px: Math.max(8, Math.min(200, px)), value: it.text ?? "", oid: it.oid });
  };

  const down = (e: React.PointerEvent) => {
    canvas.current!.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setMenu(null);
    if (touches.current.size >= 2) {
      // A second finger: drop what the first one started, and pinch or move instead.
      act.current = null; setGhost(null); setPreview(null);
      startGesture();
      return;
    }
    const pan = () => { act.current = { k: "pan", x: e.clientX, y: e.clientY, view: viewRef.current, moved: false }; };
    if (!canDraw || tool === "hand" || e.button !== 0) return pan();
    const at = boardAt(e.clientX, e.clientY);
    const [px, py] = local(e.clientX, e.clientY);
    const tol = e.pointerType === "touch" ? 22 : 12;
    if (tool === "pen" || tool === "eraser") { act.current = { k: "pen", pts: [...at] }; return; }
    if (tool === "select") {
      if (sel) for (const h of handles(sel)) {
        const [hx, hy] = handleAt(sel, screen(), h);
        if (Math.abs(px - hx) <= tol && Math.abs(py - hy) <= tol) { act.current = { k: "resize", it: sel, h }; return; }
      }
      const hit = pick(items, screen(), px, py, tol / 2);
      if (hit) { setSelected(hit.oid); act.current = { k: "move", it: hit, at, x: e.clientX, y: e.clientY, moved: false }; return; }
      setSelected(null);
      return pan();
    }
    if (tool === "text") {
      if (typing) return; // the open text box is saved when it loses focus
      e.preventDefault(); // keep the new text box focused
      setTyping({ at, x: px, y: py, px: 10 + width * 3, value: "" });
      return;
    }
    if (tool === "points") {
      // Tap inside the selected graph to plot a point there, on the nearest half grid step.
      if (sel?.shape === "graph") {
        const r = norm(sel.box);
        if (at[0] >= r.x0 && at[0] <= r.x1 && at[1] >= r.y0 && at[1] <= r.y1) {
          const g = sel.graph ?? NEW_GRAPH, [gx, gy] = graphAt(sel, screen(), px, py);
          const snap = (n: number, range: number) => { const st = niceStep(range, 20) / 2; return Number((Math.round(n / st) * st).toPrecision(8)); };
          edit(sel, { graph: { ...g, pts: [...g.pts, snap(gx, g.x[1] - g.x[0]), snap(gy, g.y[1] - g.y[0])].slice(-200) } });
          return;
        }
      }
      return pan();
    }
    act.current = { k: "make", shape: tool, x: e.clientX, y: e.clientY, at };
  };

  const move = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g && touches.current.size >= 2) {
      const [a, b] = [...touches.current.values()];
      const r = canvas.current!.getBoundingClientRect();
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, g.view.z * (Math.hypot(a.x - b.x, a.y - b.y) / (g.dist || 1))));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // The board point that was under the fingers stays under them.
      const bx = g.view.x + (g.mid.x - r.left) / r.width / g.view.z, by = g.view.y + (g.mid.y - r.top) / r.height / g.view.z;
      setView({ z, x: bx - (mid.x - r.left) / r.width / z, y: by - (mid.y - r.top) / r.height / z });
      return;
    }
    const a = act.current;
    if (!a) return;
    if (a.k === "pan") {
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 6) a.moved = true;
      const r = canvas.current!.getBoundingClientRect();
      setView({ z: a.view.z, x: a.view.x - (e.clientX - a.x) / r.width / a.view.z, y: a.view.y - (e.clientY - a.y) / r.height / a.view.z });
      return;
    }
    const [x, y] = boardAt(e.clientX, e.clientY);
    if (a.k === "pen") {
      const p = a.pts;
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 0.003 / viewRef.current.z) return; // keep strokes small
      p.push(x, y);
      const ctx = canvas.current!.getContext("2d")!;
      pixels(ctx);
      drawItem(ctx, { type: "pen", color: tool === "eraser" ? ERASER : color, width: penWidth(), points: p.slice(-4), z: 0, n: 0 }, screen());
      return;
    }
    if (a.k === "make") {
      setPreview({ type: "shape", oid: "new", shape: a.shape, color, width: lineFor(width), box: [a.at[0], a.at[1], x, y], graph: a.shape === "graph" ? NEW_GRAPH : undefined, z: 0, n: 0 });
      return;
    }
    if (a.k === "move") {
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 4) a.moved = true;
      if (!a.moved) return;
      const dx = x - a.at[0], dy = y - a.at[1], b = a.it.box;
      setGhost({ oid: a.it.oid, box: [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy] });
      return;
    }
    if (a.k === "resize") setGhost({ oid: a.it.oid, box: resize(a.it.box, a.h, x, y) });
  };

  const penWidth = () => lineFor(tool === "eraser" ? Math.min(60, width * 4) : width);

  const up = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (touches.current.size >= 2) { startGesture(); return; }
    const wasGesture = !!gesture.current;
    gesture.current = null;
    const a = act.current;
    act.current = null;
    if (!a || e.type !== "pointerup") { setGhost(null); setPreview(null); return; }
    if (a.k === "pan") {
      // A tap (not a drag) while moving around: two taps close together toggle the zoom.
      if (!a.moved && !wasGesture) {
        const now = e.timeStamp, t = lastTap.current;
        if (t && now - t.t < 350 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 30) { lastTap.current = null; toggleZoom(e.clientX, e.clientY); }
        else lastTap.current = { t: now, x: e.clientX, y: e.clientY };
      }
      return;
    }
    if (a.k === "pen") {
      if (a.pts.length >= 2 && a.pts.length <= 4000)
        onStep({ kind: "pen", color: tool === "eraser" ? ERASER : color, width: penWidth(), points: a.pts.map((n) => trim(n, viewRef.current.z)) });
      return;
    }
    if (a.k === "make") {
      const [x, y] = boardAt(e.clientX, e.clientY), v = viewRef.current;
      let b: Box = [a.at[0], a.at[1], x, y];
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < 10) {
        // A tap: a ready-made shape around that spot (a graph is square on screen).
        const pw = a.shape === "graph" ? 260 : 140, ph = a.shape === "graph" ? 260 : 90;
        const hw = pw / 2 / (size.w * v.z), hh = ph / 2 / (size.h * v.z);
        b = a.shape === "line" || a.shape === "arrow" ? [x - hw, y + hh, x + hw, y - hh] : [x - hw, y - hh, x + hw, y + hh];
      }
      const oid = newId();
      onStep({ kind: "shape", oid, shape: a.shape, color, width: lineFor(width), box: trimBox(b), graph: a.shape === "graph" ? NEW_GRAPH : undefined });
      setPreview(null);
      // Straight to Select, so the new shape can be moved or resized at once.
      setSelected(oid); setTool("select");
      return;
    }
    // The box from where the pointer let go (the same sums as while dragging).
    const [x, y] = boardAt(e.clientX, e.clientY), b = a.it.box;
    if (a.k === "move" && a.moved) { const dx = x - a.at[0], dy = y - a.at[1]; edit(a.it, { box: trimBox([b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy]) }); }
    else if (a.k === "resize") edit(a.it, { box: trimBox(resize(b, a.h, x, y)) });
    setGhost(null);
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

  // Ctrl/⌘ + Z undoes; Ctrl/⌘ + Shift + Z or Ctrl + Y redoes; Delete removes the selected shape; Esc lets go.
  // Not while typing in the chat or a graph box.
  useEffect(() => {
    if (!canDraw) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.altKey || t?.closest("input, textarea, select, [contenteditable=true]")) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === "z" && !e.shiftKey) { if (canUndo) { e.preventDefault(); onStep({ kind: "undo" }); } }
        else if ((k === "z" && e.shiftKey) || k === "y") { if (canRedo) { e.preventDefault(); onStep({ kind: "redo" }); } }
        return;
      }
      if ((k === "delete" || k === "backspace") && sel) { e.preventDefault(); onStep({ kind: "delete", oid: sel.oid }); setSelected(null); }
      else if (k === "escape") setSelected(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [canDraw, canUndo, canRedo, onStep, sel]);

  // Scrollbars: the track is everything the view may reach, the thumb is the part on screen.
  const span = 1 / view.z;
  const rx = { lo: Math.min(room.x0, view.x), hi: Math.max(room.x1, view.x + span) };
  const ry = { lo: Math.min(room.y0, view.y), hi: Math.max(room.y1, view.y + span) };
  const thumb = (lo: number, hi: number, at: number) => ({ start: ((at - lo) / (hi - lo)) * 100, len: Math.min(100, (span / (hi - lo)) * 100) });
  const tx = thumb(rx.lo, rx.hi, view.x), ty = thumb(ry.lo, ry.hi, view.y);
  function scrollDrag(axis: "x" | "y", e: React.PointerEvent<HTMLDivElement>) {
    const track = e.currentTarget.getBoundingClientRect();
    const range = axis === "x" ? rx : ry, len = axis === "x" ? track.width : track.height;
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
  }

  // The slider covers the drawing's own range (from well beyond the whole drawing to very close up); the
  // buttons, pinch and scroll keep going past both ends.
  const sMin = Math.max(MIN_ZOOM, Math.min(view.z, fitZ / 20)), sMax = Math.min(MAX_ZOOM, Math.max(view.z, fitZ * 2000));
  const logMin = Math.log(sMin), logMax = Math.log(sMax);
  const slider = Math.round(((Math.log(view.z) - logMin) / (logMax - logMin)) * 100);
  const tbtn = "inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm";
  const on = (t: boolean) => (t ? "bg-stone-200" : "hover:bg-stone-100");
  const pickColor = (c: string) => {
    setColor(c);
    if (sel && tool === "select") edit(sel, { color: c });
    else if (tool !== "pen" && !SHAPES.some((s) => s.id === tool)) setTool("pen");
  };
  const shapeIcon = SHAPES.find((s) => s.id === tool);
  const zs = items.map((i) => i.z);
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200">
      {/* The toolbar follows the theme; only the board stays white. */}
      <div className="flex flex-wrap items-center gap-1 border-b border-stone-200 bg-white px-2 py-1 text-ink" data-testid="board-toolbar">
        {canDraw && (
          <>
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={fill(t("Pen colour %s"), c)} aria-pressed={color === c && tool !== "eraser"} onClick={() => pickColor(c)}
                className={`h-7 w-7 rounded-full border-2 ${color === c && tool !== "eraser" ? "border-brand-500 ring-2 ring-brand-500/40" : "border-stone-300"}`} style={{ background: c }} />
            ))}
            <button type="button" aria-pressed={tool === "pen"} onClick={() => setTool("pen")} className={`${tbtn} ${on(tool === "pen")}`} title={t("Pen")} aria-label={t("Pen")}>✏️</button>
            <button type="button" aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")} className={`${tbtn} ${on(tool === "eraser")}`}>{t("Eraser")}</button>
            <span className="relative">
              <button type="button" onClick={() => setMenu((m) => (m === "shapes" ? null : "shapes"))} aria-expanded={menu === "shapes"} data-testid="board-shapes"
                className={`${tbtn} ${on(!!shapeIcon || menu === "shapes")}`} title={t("Shapes and graphs")}>{shapeIcon ? shapeIcon.icon : "◇"}{" "}{t("Shapes")}</button>
              {menu === "shapes" && (
                <span className="absolute left-0 top-9 z-20 grid w-48 grid-cols-2 gap-1 rounded-lg border border-stone-200 bg-white p-2 shadow-lg">
                  {SHAPES.map((s) => (
                    <button key={s.id} type="button" onClick={() => { setTool(s.id); setMenu(null); setSelected(null); }} data-testid={`board-shape-${s.id}`}
                      className={`${tbtn} justify-start gap-2 ${on(tool === s.id)}`}><span className="w-4 text-center">{s.icon}</span>{t(s.label)}</button>
                  ))}
                </span>
              )}
            </span>
            <button type="button" aria-pressed={tool === "text"} onClick={() => { setTool("text"); setSelected(null); }} className={`${tbtn} font-serif font-bold ${on(tool === "text")}`} title={t("Text: tap the board and type")} data-testid="board-text">T</button>
            <button type="button" aria-pressed={tool === "select"} onClick={() => setTool("select")} className={`${tbtn} ${on(tool === "select")}`} title={t("Select, move and resize shapes")} data-testid="board-select">{t("⬚ Select")}</button>
            <span className="relative">
              <button type="button" onClick={() => setMenu((m) => (m === "size" ? null : "size"))} aria-expanded={menu === "size"} aria-label={fill(t("Pen size %s"), width)} title={t("Pen size")} data-testid="board-size"
                className={`${tbtn} gap-1.5 ${on(menu === "size")}`}>
                <span className="inline-block rounded-full" style={{ width: Math.min(18, width + 2), height: Math.min(18, width + 2), background: tool === "eraser" ? "#a8a29e" : color }} />
                <span className="text-xs tabular-nums">{width}</span>
              </button>
              {menu === "size" && (
                <span className="absolute left-0 top-9 z-20 flex w-56 flex-col gap-2 rounded-lg border border-stone-200 bg-white p-2 shadow-lg" data-testid="board-size-panel">
                  <span className="flex flex-wrap items-center gap-1">
                    {SIZES.map((w) => (
                      <button key={w} type="button" aria-label={fill(t("Size %s"), w)} aria-pressed={width === w} onClick={() => { setWidth(w); setMenu(null); if (sel && tool === "select") edit(sel, { width: lineFor(w) }); }}
                        className={`flex h-8 w-8 items-center justify-center rounded-md ${on(width === w)}`}>
                        <span className="inline-block rounded-full" style={{ width: Math.min(24, w + 1), height: Math.min(24, w + 1), background: "currentColor" }} />
                      </button>
                    ))}
                  </span>
                  <label className="flex items-center gap-2 text-xs">
                    {t("Size")}
                    <input type="range" min={1} max={40} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="flex-1 accent-brand-600" aria-label={t("Pen size")} />
                    <span className="w-6 text-right tabular-nums">{width}</span>
                  </label>
                </span>
              )}
            </span>
            <button type="button" aria-pressed={tool === "hand"} onClick={() => setTool((t) => (t === "hand" ? "pen" : "hand"))} className={`${tbtn} ${on(tool === "hand")}`} title={t("Move around the board; double tap to zoom")}>{t("✋ Move")}</button>
            <button type="button" onClick={() => onStep({ kind: "undo" })} disabled={!canUndo} className={`${tbtn} hover:bg-stone-100 disabled:opacity-40`} aria-label={t("Undo")} title={t("Undo (Ctrl+Z)")} data-testid="board-undo">↶</button>
            <button type="button" onClick={() => onStep({ kind: "redo" })} disabled={!canRedo} className={`${tbtn} hover:bg-stone-100 disabled:opacity-40`} aria-label={t("Redo")} title={t("Redo (Ctrl+Shift+Z)")} data-testid="board-redo">↷</button>
            <button type="button" onClick={() => { setSelected(null); onStep({ kind: "clear" }); }} className={`${tbtn} text-red-700 hover:bg-stone-100`}>{t("Clear")}</button>
          </>
        )}
        <span className="ml-auto inline-flex items-center gap-1" role="group" aria-label={t("Zoom")}>
          <button type="button" onClick={() => zoomTo(view.z / 1.25)} disabled={view.z <= MIN_ZOOM * 1.001} className={`${tbtn} hover:bg-stone-100 disabled:opacity-40`} aria-label={t("Zoom out")}>−</button>
          <input type="range" min={0} max={100} value={slider} aria-label={t("Zoom")} className="w-20 accent-brand-600 sm:w-28"
            onChange={(e) => zoomTo(Math.exp(logMin + (Number(e.target.value) / 100) * (logMax - logMin)))} />
          <button type="button" onClick={() => zoomTo(view.z * 1.25)} disabled={view.z >= MAX_ZOOM} className={`${tbtn} hover:bg-stone-100 disabled:opacity-40`} aria-label={t("Zoom in")}>+</button>
          <span className="w-14 text-right text-xs tabular-nums" data-testid="board-zoom">{pct(view.z)}</span>
          <button type="button" onClick={fit} className={`${tbtn} text-xs hover:bg-stone-100`} title={t("Show the whole drawing")}>{t("Fit")}</button>
        </span>
      </div>
      {/* 16:9 on every screen, so a drawing lands in the same place for everyone. */}
      <div ref={box} className="relative w-full" style={{ background: "#ffffff", aspectRatio: "16 / 9" }}>
        <canvas ref={canvas} data-tool={tool}
          className={`absolute inset-0 h-full w-full touch-none ${!canDraw || tool === "hand" ? "cursor-grab" : tool === "select" ? "cursor-default" : tool === "text" ? "cursor-text" : "cursor-crosshair"}`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onDoubleClick={(e) => {
            if (!canDraw || tool === "hand") return toggleZoom(e.clientX, e.clientY);
            // Double click a text box to change its words.
            if (tool === "select") { const [px, py] = local(e.clientX, e.clientY); const hit = pick(items, screen(), px, py, 6); if (hit?.shape === "text") editText(hit); }
          }}
          aria-label={t("Whiteboard")} role="img" />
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
        {typing && (
          <textarea autoFocus value={typing.value} data-testid="board-typing" aria-label={t("Type on the board")} rows={typing.value.split("\n").length}
            onChange={(e) => setTyping({ ...typing, value: e.target.value })} onBlur={commitText}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commitText(); }
              else if (e.key === "Escape") { e.preventDefault(); setTyping(null); }
            }}
            placeholder={t("Type, then Enter")} className="absolute z-20 resize-none overflow-hidden p-0 outline-none"
            style={{
              left: typing.x, top: typing.y, fontSize: typing.px, lineHeight: LINE_GAP, fontFamily: TEXT_FONT, color, background: "rgb(255 255 255 / 0.85)",
              border: "1px dashed #0284c7", minWidth: "6em", width: `${Math.max(6, ...typing.value.split("\n").map((l) => l.length + 2))}ch`, maxWidth: `calc(100% - ${typing.x}px)`,
            }} />
        )}
        {children}
      </div>
      {/* Below the board, so selecting never shifts the board under the finger. */}
      {canDraw && sel && (tool === "select" || tool === "points") && (
        <SelectedBar it={sel} tool={tool} setTool={setTool} tbtn={tbtn} on={on}
          onDelete={() => { onStep({ kind: "delete", oid: sel.oid }); setSelected(null); }}
          onFront={() => edit(sel, { z: Math.max(0, ...zs) + 1 })} onBack={() => edit(sel, { z: Math.min(0, ...zs) - 1 })}
          onGraph={(g) => edit(sel, { graph: g })} onEditText={() => editText(sel)} />
      )}
    </div>
  );
}

/** The bar for the selected shape: delete, layer order, and for a graph its ranges, functions and points. */
function SelectedBar({ it, tool, setTool, tbtn, on, onDelete, onFront, onBack, onGraph, onEditText }: {
  it: Shape; tool: Tool; setTool(t: Tool): void; tbtn: string; on(t: boolean): string;
  onDelete(): void; onFront(): void; onBack(): void; onGraph(g: Graph): void; onEditText(): void;
}) {
  const t = useT();
  const g = it.graph ?? NEW_GRAPH;
  const [fn, setFn] = useState("");
  const [bad, setBad] = useState(false);
  const label = t(LABELS[it.shape] ?? "Shape");
  const range = (axis: "x" | "y", i: 0 | 1, v: string) => {
    const n = Number(v), r: [number, number] = [...g[axis]];
    r[i] = n;
    if (Number.isFinite(n) && r[1] > r[0] && r[1] - r[0] < 1e9) onGraph({ ...g, [axis]: r });
  };
  const num = "input h-8 w-16 px-1 py-0 text-xs";
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") e.currentTarget.blur(); };
  return (
    <div className="flex flex-wrap items-center gap-1 border-t border-stone-200 bg-white px-2 py-1 text-xs text-ink" data-testid="board-selected">
      <span className="font-medium">{label}</span>
      <span className="text-stone-500">{t("· drag to move, handles to resize")}</span>
      <button type="button" onClick={onFront} className={`${tbtn} text-xs hover:bg-stone-100`}>{t("To front")}</button>
      <button type="button" onClick={onBack} className={`${tbtn} text-xs hover:bg-stone-100`}>{t("To back")}</button>
      <button type="button" onClick={onDelete} className={`${tbtn} text-xs text-red-700 hover:bg-stone-100`} data-testid="board-delete">{t("Delete")}</button>
      {it.shape === "text" && <button type="button" onClick={onEditText} className={`${tbtn} text-xs hover:bg-stone-100`} data-testid="board-edit-text">{t("✎ Edit text")}</button>}
      {it.shape === "graph" && (
        <span className="flex w-full flex-wrap items-center gap-1 pt-1">
          <span>x</span>
          <input key={`x0${g.x[0]}`} defaultValue={g.x[0]} type="number" aria-label={t("x from")} className={num} onBlur={(e) => range("x", 0, e.target.value)} onKeyDown={enter} />
          <span>to</span>
          <input key={`x1${g.x[1]}`} defaultValue={g.x[1]} type="number" aria-label={t("x to")} className={num} onBlur={(e) => range("x", 1, e.target.value)} onKeyDown={enter} />
          <span className="ml-2">y</span>
          <input key={`y0${g.y[0]}`} defaultValue={g.y[0]} type="number" aria-label={t("y from")} className={num} onBlur={(e) => range("y", 0, e.target.value)} onKeyDown={enter} />
          <span>to</span>
          <input key={`y1${g.y[1]}`} defaultValue={g.y[1]} type="number" aria-label={t("y to")} className={num} onBlur={(e) => range("y", 1, e.target.value)} onKeyDown={enter} />
          <form className="ml-2 inline-flex items-center gap-1" onSubmit={(e) => {
            e.preventDefault();
            if (!fn.trim()) return;
            if (!compile(fn)) { setBad(true); return; }
            onGraph({ ...g, fns: [...g.fns, fn.trim().replace(/^\s*y\s*=\s*/i, "")].slice(-6) }); setFn("");
          }}>
            <span>y =</span>
            <input value={fn} onChange={(e) => { setFn(e.target.value); setBad(false); }} placeholder="2x + 1, x^2, sin(x)" maxLength={80} aria-label={t("Function")} data-testid="board-fn"
              className={`input h-8 w-36 px-1 py-0 text-xs ${bad ? "border-red-500" : ""}`} />
            <button type="submit" className={`${tbtn} text-xs hover:bg-stone-100`}>{t("Plot")}</button>
          </form>
          {bad && <span className="text-red-700">{t("Use numbers, x, + − × ÷ ^, brackets, sin, cos, tan, sqrt, log, ln, abs.")}</span>}
          {g.fns.map((f, i) => (
            <span key={`${f}${i}`} className="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5">
              y = {f}
              <button type="button" aria-label={fill(t("Remove y = %s"), f)} onClick={() => onGraph({ ...g, fns: g.fns.filter((_, j) => j !== i) })}>✕</button>
            </span>
          ))}
          <button type="button" aria-pressed={tool === "points"} onClick={() => setTool(tool === "points" ? "select" : "points")} className={`${tbtn} text-xs ${on(tool === "points")}`} data-testid="board-points">
            {tool === "points" ? t("Done adding points") : "• Add points"}
          </button>
          {g.pts.length > 0 && <button type="button" onClick={() => onGraph({ ...g, pts: [] })} className={`${tbtn} text-xs hover:bg-stone-100`}>{t("Clear points")}</button>}
        </span>
      )}
    </div>
  );
}
