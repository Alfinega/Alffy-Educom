/**
 * The whiteboard's data: a log of steps that every screen replays the same way, the shapes and graphs it
 * builds, how they are drawn, and a small safe maths parser for graph functions (no eval).
 *
 * Positions are board units: the first 16:9 screenful runs from 0 to 1 across and down.
 */

export type Box = [number, number, number, number]; // x0, y0, x1, y1 (a line runs from the first point to the second)
export type ShapeKind = "line" | "arrow" | "rect" | "ellipse" | "triangle" | "graph" | "text";
export const SHAPES: { id: ShapeKind; label: string; icon: string }[] = [
  { id: "line", label: "Line", icon: "╱" },
  { id: "arrow", label: "Arrow", icon: "↗" },
  { id: "rect", label: "Rectangle", icon: "▭" },
  { id: "ellipse", label: "Circle", icon: "◯" },
  { id: "triangle", label: "Triangle", icon: "△" },
  { id: "graph", label: "Graph", icon: "📈" },
];
export const LABELS: Record<ShapeKind, string> = { line: "Line", arrow: "Arrow", rect: "Rectangle", ellipse: "Circle", triangle: "Triangle", graph: "Graph", text: "Text" };
/** A graph's ranges, functions (like "2x + 1" or "sin(x)") and plotted points (x, y pairs). */
export type Graph = { x: [number, number]; y: [number, number]; fns: string[]; pts: number[] };
export const NEW_GRAPH: Graph = { x: [-10, 10], y: [-10, 10], fns: [], pts: [] };

/** One step in the board's log, as stored. */
export type Stroke = {
  kind: "pen" | "clear" | "undo" | "redo" | "shape" | "edit" | "delete";
  color?: string; width?: number; points?: number[];
  oid?: string; shape?: ShapeKind; box?: Box; graph?: Graph; z?: number; text?: string;
};

export type Item =
  | { type: "pen"; color: string; width: number; points: number[]; z: number; n: number }
  | { type: "shape"; oid: string; shape: ShapeKind; color: string; width: number; box: Box; graph?: Graph; text?: string; z: number; n: number };
export type Shape = Extract<Item, { type: "shape" }>;

/**
 * Replays the log. Undo takes back the last step (a stroke, shape, move, resize, delete or clear) and redo puts it
 * back; any new step after an undo drops what could have been redone.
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
  const items: Item[] = [];
  const shapes = new Map<string, Shape>();
  let n = 0;
  for (const s of done.slice(from)) {
    if (s.kind === "pen" && s.points) items.push({ type: "pen", color: s.color ?? "#111827", width: s.width ?? 3, points: s.points, z: 0, n: n++ });
    else if (s.kind === "shape" && s.oid && s.shape && s.box) {
      const it: Shape = { type: "shape", oid: s.oid, shape: s.shape, color: s.color ?? "#111827", width: s.width ?? 3, box: s.box, graph: s.graph, text: s.text, z: 0, n: n++ };
      shapes.set(s.oid, it); items.push(it);
    } else if (s.kind === "edit" && s.oid) {
      const it = shapes.get(s.oid);
      if (!it) continue;
      if (s.box) it.box = s.box;
      if (s.graph) it.graph = s.graph;
      if (s.text) it.text = s.text;
      if (s.color) it.color = s.color;
      if (s.width) it.width = s.width;
      if (s.z != null) it.z = s.z;
    } else if (s.kind === "delete" && s.oid) {
      const it = shapes.get(s.oid);
      if (it) { shapes.delete(s.oid); items.splice(items.indexOf(it), 1); }
    }
  }
  // Each replay builds new item objects, and edits replace boxes rather than change them, so the log stays as sent.
  items.sort((a, b) => a.z - b.z || a.n - b.n);
  return { items, canUndo: done.length > 0, canRedo: undone.length > 0 };
}

export type Rect = { x0: number; y0: number; x1: number; y1: number };
export const norm = (b: Box): Rect => ({ x0: Math.min(b[0], b[2]), y0: Math.min(b[1], b[3]), x1: Math.max(b[0], b[2]), y1: Math.max(b[1], b[3]) });

/** The drawn area, together with the first screenful. */
export function extentOf(items: Item[]): Rect {
  const r: Rect = { x0: 0, y0: 0, x1: 1, y1: 1 };
  const add = (x: number, y: number) => { if (x < r.x0) r.x0 = x; if (x > r.x1) r.x1 = x; if (y < r.y0) r.y0 = y; if (y > r.y1) r.y1 = y; };
  for (const it of items) {
    if (it.type === "pen") for (let i = 0; i + 1 < it.points.length; i += 2) add(it.points[i], it.points[i + 1]);
    else { add(it.box[0], it.box[1]); add(it.box[2], it.box[3]); }
  }
  return r;
}

export type View = { z: number; x: number; y: number };
export type Screen = { w: number; h: number; v: View };
export const sx = (s: Screen, x: number) => (x - s.v.x) * s.w * s.v.z;
export const sy = (s: Screen, y: number) => (y - s.v.y) * s.h * s.v.z;
const lineWidth = (s: Screen, width: number) => Math.max(0.5, (width * s.w * s.v.z) / 800);

/**
 * Draws one item. Points are turned into screen pixels here, in full precision, rather than by a canvas
 * transform, which would blur and shake lines when zoomed very far in.
 */
export function drawItem(ctx: CanvasRenderingContext2D, it: Item, s: Screen) {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = it.color; ctx.fillStyle = it.color;
  ctx.lineWidth = lineWidth(s, it.width);
  if (it.type === "pen") {
    const p = it.points;
    if (p.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(sx(s, p[0]), sy(s, p[1]));
    if (p.length === 2) ctx.lineTo(sx(s, p[0]) + 0.1, sy(s, p[1]));
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(sx(s, p[i]), sy(s, p[i + 1]));
    ctx.stroke();
    return;
  }
  const [ax, ay, bx, by] = [sx(s, it.box[0]), sy(s, it.box[1]), sx(s, it.box[2]), sy(s, it.box[3])];
  ctx.beginPath();
  switch (it.shape) {
    case "line":
      ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      break;
    case "arrow": {
      ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      const len = Math.hypot(bx - ax, by - ay), head = Math.min(len * 0.4, ctx.lineWidth * 4 + 8);
      const a = Math.atan2(by - ay, bx - ax);
      ctx.beginPath();
      ctx.moveTo(bx, by); ctx.lineTo(bx - head * Math.cos(a - 0.45), by - head * Math.sin(a - 0.45));
      ctx.lineTo(bx - head * Math.cos(a + 0.45), by - head * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill();
      break;
    }
    case "rect":
      ctx.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)); ctx.stroke();
      break;
    case "ellipse":
      ctx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2, 0, 0, Math.PI * 2); ctx.stroke();
      break;
    case "triangle": // the tip sits on the side the shape was drawn from, so dragging upwards turns it over
      ctx.moveTo((ax + bx) / 2, ay); ctx.lineTo(bx, by); ctx.lineTo(ax, by); ctx.closePath(); ctx.stroke();
      break;
    case "text":
      drawText(ctx, it, { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) });
      break;
    case "graph":
      drawGraph(ctx, it, { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) });
      break;
  }
}

export const TEXT_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const LINE_GAP = 1.25;

/** The text's size follows its box, so dragging a handle makes the words bigger or smaller. */
function drawText(ctx: CanvasRenderingContext2D, it: Shape, r: Rect) {
  const lines = (it.text ?? "").split("\n");
  const W = r.x1 - r.x0, H = r.y1 - r.y0;
  if (H < 2 || !lines.length) return;
  ctx.font = `100px ${TEXT_FONT}`;
  const widest = Math.max(1, ...lines.map((l) => ctx.measureText(l).width));
  const px = Math.min(H / (lines.length * LINE_GAP), (W / widest) * 100);
  if (px < 0.5) return;
  ctx.font = `${px}px ${TEXT_FONT}`;
  ctx.fillStyle = it.color; ctx.textAlign = "left"; ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, r.x0, r.y0 + i * px * LINE_GAP + px * 0.1));
}

/** The box, in screen pixels, that text needs at a given font size. */
export function textSize(text: string, px: number) {
  const lines = text.split("\n");
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = `${px}px ${TEXT_FONT}`;
  return { w: Math.max(px / 2, ...lines.map((l) => ctx.measureText(l).width)) + 2, h: lines.length * px * LINE_GAP };
}

const PLOT = ["#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed", "#0891b2"];

/** A tidy step for grid lines: 1, 2 or 5 times a power of ten, giving about `n` lines. */
export function niceStep(range: number, n = 10) {
  const raw = range / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}
const label = (n: number) => String(Number(n.toPrecision(6)));

/** Squared paper, axes with numbers, function curves and labelled points, all inside the graph's box. */
function drawGraph(ctx: CanvasRenderingContext2D, it: Shape, r: Rect) {
  const g = it.graph ?? NEW_GRAPH;
  const W = r.x1 - r.x0, H = r.y1 - r.y0;
  if (W < 4 || H < 4) return;
  const [gx0, gx1] = g.x, [gy0, gy1] = g.y;
  const px = (x: number) => r.x0 + ((x - gx0) / (gx1 - gx0)) * W;
  const py = (y: number) => r.y1 - ((y - gy0) / (gy1 - gy0)) * H;
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x0, r.y0, W, H); ctx.clip();
  ctx.fillStyle = "#ffffff"; ctx.fillRect(r.x0, r.y0, W, H);
  const font = Math.max(9, Math.min(16, Math.min(W, H) / 28));
  const stepX = niceStep(gx1 - gx0, Math.max(2, Math.min(20, W / 30))), stepY = niceStep(gy1 - gy0, Math.max(2, Math.min(20, H / 30)));
  // Squared paper: light lines at each step, a little darker every fifth.
  ctx.lineWidth = 1;
  for (let x = Math.ceil(gx0 / stepX) * stepX; x <= gx1 + 1e-9; x += stepX) {
    ctx.strokeStyle = Math.round(x / stepX) % 5 === 0 ? "#d6d3d1" : "#eeeceb";
    ctx.beginPath(); ctx.moveTo(px(x), r.y0); ctx.lineTo(px(x), r.y1); ctx.stroke();
  }
  for (let y = Math.ceil(gy0 / stepY) * stepY; y <= gy1 + 1e-9; y += stepY) {
    ctx.strokeStyle = Math.round(y / stepY) % 5 === 0 ? "#d6d3d1" : "#eeeceb";
    ctx.beginPath(); ctx.moveTo(r.x0, py(y)); ctx.lineTo(r.x1, py(y)); ctx.stroke();
  }
  // Axes, where zero is in view; otherwise along the edge.
  const axX = gy0 <= 0 && gy1 >= 0 ? py(0) : r.y1, axY = gx0 <= 0 && gx1 >= 0 ? px(0) : r.x0;
  ctx.strokeStyle = "#44403c"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(r.x0, axX); ctx.lineTo(r.x1, axX); ctx.moveTo(axY, r.y0); ctx.lineTo(axY, r.y1); ctx.stroke();
  ctx.fillStyle = "#57534e"; ctx.font = `${font}px system-ui, sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  const everyX = Math.max(1, Math.ceil((font * 3) / (W / ((gx1 - gx0) / stepX)))), everyY = Math.max(1, Math.ceil((font * 1.6) / (H / ((gy1 - gy0) / stepY))));
  for (let x = Math.ceil(gx0 / stepX) * stepX; x <= gx1 + 1e-9; x += stepX) {
    const k = Math.round(x / stepX);
    if (k === 0 || k % everyX) continue;
    ctx.fillText(label(x), px(x), Math.min(axX + 3, r.y1 - font - 2));
  }
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  for (let y = Math.ceil(gy0 / stepY) * stepY; y <= gy1 + 1e-9; y += stepY) {
    const k = Math.round(y / stepY);
    if (k === 0 || k % everyY) continue;
    ctx.fillText(label(y), Math.max(axY - 4, r.x0 + font * 2.2), py(y));
  }
  // Function curves, one sample per pixel or two; a jump off the graph breaks the line.
  ctx.lineWidth = Math.max(1.5, Math.min(4, Math.min(W, H) / 150));
  g.fns.forEach((src, i) => {
    const f = compile(src);
    if (!f) return;
    ctx.strokeStyle = PLOT[i % PLOT.length];
    ctx.beginPath();
    let pen = false;
    const steps = Math.max(50, Math.min(1500, Math.round(W / 1.5)));
    for (let k = 0; k <= steps; k++) {
      const x = gx0 + ((gx1 - gx0) * k) / steps, y = f(x);
      const off = !Number.isFinite(y) || y < gy0 - (gy1 - gy0) * 2 || y > gy1 + (gy1 - gy0) * 2;
      if (off) { pen = false; continue; }
      if (pen) ctx.lineTo(px(x), py(y)); else ctx.moveTo(px(x), py(y));
      pen = true;
    }
    ctx.stroke();
    ctx.fillStyle = PLOT[i % PLOT.length]; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(`y = ${src}`, r.x0 + 6, r.y0 + 4 + i * (font + 4));
  });
  // Points, with their coordinates.
  ctx.fillStyle = it.color; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
  for (let i = 0; i + 1 < g.pts.length; i += 2) {
    const x = px(g.pts[i]), y = py(g.pts[i + 1]);
    ctx.beginPath(); ctx.arc(x, y, Math.max(3, font / 3), 0, Math.PI * 2); ctx.fill();
    ctx.fillText(`(${label(g.pts[i])}, ${label(g.pts[i + 1])})`, x + 5, y - 3);
  }
  ctx.restore();
  ctx.strokeStyle = "#a8a29e"; ctx.lineWidth = 1;
  ctx.strokeRect(r.x0, r.y0, W, H);
}

/** Where a screen point falls on a graph, in the graph's own numbers. */
export function graphAt(it: Shape, s: Screen, px: number, py: number): [number, number] {
  const g = it.graph ?? NEW_GRAPH, r = norm(it.box);
  const fx = (px - sx(s, r.x0)) / (sx(s, r.x1) - sx(s, r.x0)), fy = (sy(s, r.y1) - py) / (sy(s, r.y1) - sy(s, r.y0));
  return [g.x[0] + fx * (g.x[1] - g.x[0]), g.y[0] + fy * (g.y[1] - g.y[0])];
}

/* ── Picking and handles (in screen pixels, so they are the same size at any zoom) ── */

const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

/** The topmost shape under a screen point, if any. */
export function pick(items: Item[], s: Screen, px: number, py: number, tol: number): Shape | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.type !== "shape") continue;
    const [ax, ay, bx, by] = [sx(s, it.box[0]), sy(s, it.box[1]), sx(s, it.box[2]), sy(s, it.box[3])];
    const lw = lineWidth(s, it.width) / 2;
    if (it.shape === "line" || it.shape === "arrow") { if (segDist(px, py, ax, ay, bx, by) <= tol + lw) return it; continue; }
    if (px >= Math.min(ax, bx) - tol && px <= Math.max(ax, bx) + tol && py >= Math.min(ay, by) - tol && py <= Math.max(ay, by) + tol) return it;
  }
  return null;
}

/** Handles: a line has its two ends; other shapes have corners and side middles. [fx, fy] say which edges move. */
export function handles(it: Shape): [number, number][] {
  if (it.shape === "line" || it.shape === "arrow") return [[0, 0], [1, 1]];
  return [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
}
export const handleAt = (it: Shape, s: Screen, [fx, fy]: [number, number]) =>
  [sx(s, it.box[0] + (it.box[2] - it.box[0]) * fx), sy(s, it.box[1] + (it.box[3] - it.box[1]) * fy)] as const;

/** A box with one handle dragged to a board point. */
export function resize(b: Box, [fx, fy]: [number, number], x: number, y: number): Box {
  const n: Box = [...b];
  if (fx === 0) n[0] = x; else if (fx === 1) n[2] = x;
  if (fy === 0) n[1] = y; else if (fy === 1) n[3] = y;
  return n;
}

/* ── Graph functions: a tiny, safe maths parser ── */

type Fn = (x: number) => number;
const FUNCS: Record<string, (a: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round,
};
const cache = new Map<string, Fn | null>();

/**
 * Turns text such as "2x^2 - 3x + 1", "sin(x)", "y = 1/x" or "2(x+1)" into a function of x, or null when it
 * can't be read. Only numbers, x, pi, e, + - * / ^, brackets and the functions above are allowed.
 */
export function compile(src: string): Fn | null {
  const key = src.trim();
  if (cache.has(key)) return cache.get(key)!;
  let out: Fn | null = null;
  try { out = parse(key.replace(/^\s*y\s*=/i, "")); } catch { out = null; }
  if (cache.size > 200) cache.clear();
  cache.set(key, out);
  return out;
}

function parse(text: string): Fn {
  const toks = text.toLowerCase().match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-z]+|[-+*/^()]|\S/g) ?? [];
  let i = 0;
  const peek = () => toks[i], next = () => toks[i++];
  const fail = (): never => { throw new Error("bad"); };
  const startsAtom = (t?: string) => !!t && (/^[\d.]/.test(t) || /^[a-z]/.test(t) || t === "(");
  const expr = (): Fn => {
    let f = term();
    while (peek() === "+" || peek() === "-") {
      const op = next(), a = f, b = term();
      f = op === "+" ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return f;
  };
  const term = (): Fn => {
    let f = unary();
    for (;;) {
      const t = peek();
      if (t === "*" || t === "/") { next(); const a = f, b = unary(); f = t === "*" ? (x) => a(x) * b(x) : (x) => a(x) / b(x); }
      else if (startsAtom(t)) { const a = f, b = power(); f = (x) => a(x) * b(x); } // 2x, 3sin(x), x(x+1)
      else return f;
    }
  };
  const unary = (): Fn => {
    if (peek() === "-") { next(); const a = unary(); return (x) => -a(x); }
    if (peek() === "+") { next(); return unary(); }
    return power();
  };
  const power = (): Fn => {
    const a = atom();
    if (peek() === "^") { next(); const b = unary(); return (x) => Math.pow(a(x), b(x)); }
    return a;
  };
  const atom = (): Fn => {
    const t = next();
    if (t === undefined) return fail();
    if (/^[\d.]/.test(t)) { const n = Number(t); if (!Number.isFinite(n)) fail(); return () => n; }
    if (t === "(") { const f = expr(); if (next() !== ")") fail(); return f; }
    if (t === "x") return (x) => x;
    if (t === "pi") return () => Math.PI;
    if (t === "e") return () => Math.E;
    const fn = FUNCS[t];
    if (fn) {
      if (peek() === "(") { next(); const a = expr(); if (next() !== ")") fail(); return (x) => fn(a(x)); }
      const a = power(); return (x) => fn(a(x)); // sin x
    }
    return fail();
  };
  const f = expr();
  if (i !== toks.length) fail();
  f(1); // make sure it runs
  return f;
}
