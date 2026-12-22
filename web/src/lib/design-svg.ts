/* Design files (C-EDU-085) drawn as SVG. Every value is checked by cleanContent before it gets here, and text is escaped. */
import type { DesignContent, Shape } from "./workspace-rules";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => Math.round(v * 100) / 100;

export function shapeSvg(x: Shape): string {
  const box = { x: Math.min(x.x, x.x + x.w), y: Math.min(x.y, x.y + x.h), w: Math.abs(x.w), h: Math.abs(x.h) };
  const cx = n(box.x + box.w / 2), cy = n(box.y + box.h / 2);
  const rot = x.rotation ? ` transform="rotate(${n(x.rotation)} ${cx} ${cy})"` : "";
  const paint = `fill="${x.fill}" stroke="${x.stroke}" stroke-width="${n(x.strokeWidth)}"`;
  if (x.type === "rect") return `<rect x="${n(box.x)}" y="${n(box.y)}" width="${n(box.w)}" height="${n(box.h)}" ${paint}${rot}/>`;
  if (x.type === "ellipse") return `<ellipse cx="${cx}" cy="${cy}" rx="${n(box.w / 2)}" ry="${n(box.h / 2)}" ${paint}${rot}/>`;
  if (x.type === "line") return `<line x1="${n(x.x)}" y1="${n(x.y)}" x2="${n(x.x + x.w)}" y2="${n(x.y + x.h)}" stroke="${x.stroke === "none" ? x.fill : x.stroke}" stroke-width="${n(Math.max(1, x.strokeWidth))}"${rot}/>`;
  const lines = x.text.split("\n");
  return `<text x="${n(x.x)}" y="${n(x.y + x.fontSize)}" font-family="system-ui, sans-serif" font-size="${n(x.fontSize)}"${x.bold ? ' font-weight="700"' : ""} fill="${x.fill === "none" ? "#000000" : x.fill}"${rot}>${lines.map((l, i) => `<tspan x="${n(x.x)}" dy="${i ? n(x.fontSize * 1.2) : 0}">${esc(l)}</tspan>`).join("")}</text>`;
}

export function designSvg(d: DesignContent): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${d.width}" height="${d.height}" viewBox="0 0 ${d.width} ${d.height}"><rect width="100%" height="100%" fill="${d.background}"/>${d.shapes.map(shapeSvg).join("")}</svg>`;
}
