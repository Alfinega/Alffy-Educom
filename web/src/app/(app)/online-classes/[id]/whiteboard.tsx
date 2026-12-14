"use client";
import { useEffect, useRef, useState } from "react";

export type Stroke = { kind: "pen" | "clear"; color?: string; width?: number; points?: number[] };

const COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#d97706"];
const ERASER = "#ffffff";

/**
 * A shared whiteboard. Only the teacher draws; strokes are kept as points between 0 and 1, so the board looks
 * the same on a phone and a big screen, and a whole lesson's drawing is a few kilobytes.
 */
export function Whiteboard({ strokes, canDraw, onStroke, onClear }: { strokes: Stroke[]; canDraw: boolean; onStroke(s: Stroke): void; onClear(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<number[] | null>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(3);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const draw = (ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number) => {
    const p = s.points ?? [];
    if (p.length < 2) return;
    ctx.strokeStyle = s.color ?? "#111827";
    ctx.lineWidth = ((s.width ?? 3) * w) / 800;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(p[0] * w, p[1] * h);
    if (p.length === 2) ctx.lineTo(p[0] * w + 0.1, p[1] * h);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * w, p[i + 1] * h);
    ctx.stroke();
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr; c.height = size.h * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, size.w, size.h);
    for (const s of strokes) if (s.kind === "pen") draw(ctx, s, size.w, size.h);
  }, [strokes, size]);

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const down = (e: React.PointerEvent) => {
    if (!canDraw) return;
    canvas.current!.setPointerCapture(e.pointerId);
    live.current = at(e);
  };
  const move = (e: React.PointerEvent) => {
    if (!live.current) return;
    const [x, y] = at(e), p = live.current;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 0.003) return; // keep strokes small
    p.push(x, y);
    const ctx = canvas.current!.getContext("2d")!;
    draw(ctx, { kind: "pen", color, width, points: p.slice(-4) }, size.w, size.h);
  };
  const up = () => {
    const p = live.current;
    live.current = null;
    if (p && p.length >= 2 && p.length <= 4000) onStroke({ kind: "pen", color, width: color === ERASER ? Math.min(16, width * 4) : width, points: p });
  };

  return (
    <div ref={box} className="relative h-full w-full bg-white">
      <canvas ref={canvas} className={`h-full w-full ${canDraw ? "cursor-crosshair touch-none" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Whiteboard" role="img" />
      {canDraw && (
        <div className="absolute left-2 top-2 flex flex-wrap items-center gap-1 rounded-lg bg-white/90 p-1 shadow">
          {COLORS.map((c) => <button key={c} type="button" aria-label={`Pen colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={`h-6 w-6 rounded-full border-2 ${color === c ? "border-stone-900" : "border-white"}`} style={{ background: c }} />)}
          <button type="button" aria-pressed={color === ERASER} onClick={() => setColor(ERASER)} className={`rounded px-2 text-xs ${color === ERASER ? "bg-stone-200" : ""}`}>Eraser</button>
          <select value={width} onChange={(e) => setWidth(Number(e.target.value))} className="rounded border border-stone-300 text-xs" aria-label="Pen size">
            {[2, 3, 5, 8].map((w) => <option key={w} value={w}>{w === 2 ? "Fine" : w === 3 ? "Normal" : w === 5 ? "Thick" : "Marker"}</option>)}
          </select>
          <button type="button" onClick={onClear} className="rounded px-2 text-xs text-red-700">Clear</button>
        </div>
      )}
    </div>
  );
}
