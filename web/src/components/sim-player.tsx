"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { runSim, type Sim } from "@/lib/sims";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

/* Science simulation player (C-EDU-082): sliders on the left, a live drawing, and the results from lib/sims. */

type Props = { sim: Sim; initial?: Record<string, number>; onParams?: (p: Record<string, number>) => void };

const fmt = (v: number | null, unit: string) => (v == null ? "—" : `${v.toLocaleString("en-GB", { maximumFractionDigits: 3 })}${unit ? ` ${unit}` : ""}`);

export function SimPlayer({ sim, initial, onParams }: Props) {
  const t = useT();
  const [params, setParams] = useState<Record<string, number>>(() => Object.fromEntries(sim.params.map((p) => [p.key, initial?.[p.key] ?? p.value])));
  const result = useMemo(() => runSim(sim.key, params), [sim.key, params]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const t0 = useRef(0);

  useEffect(() => { onParams?.(result?.params ?? params); }, [result, params, onParams]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !result) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    t0.current = performance.now();
    const draw = (now: number) => {
      const t = (now - t0.current) / 1000;
      const w = c.width, h = c.height;
      ctx.clearRect(0, 0, w, h);
      const ink = getComputedStyle(c).color || "#1c1917";
      ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = 2; ctx.font = "12px system-ui";
      drawSim(ctx, sim.key, result.params, t, w, h);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sim.key, result]);

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]" data-testid="sim-player">
      <div className="card space-y-3">
        {sim.params.map((p) => (
          <div key={p.key}>
            <label className="label" htmlFor={`p-${p.key}`}>{t(p.label)}{p.options ? "" : `: ${fmt(params[p.key], p.unit)}`}</label>
            {p.options ? (
              <select id={`p-${p.key}`} className="input" value={params[p.key]} onChange={(e) => setParams({ ...params, [p.key]: Number(e.target.value) })}>
                {p.options.map((o) => <option key={o.value} value={o.value}>{t(o.label)}</option>)}
              </select>
            ) : (
              <input id={`p-${p.key}`} type="range" className="w-full" min={p.min} max={p.max} step={p.step} value={params[p.key]} onChange={(e) => setParams({ ...params, [p.key]: Number(e.target.value) })} />
            )}
          </div>
        ))}
        <button type="button" className="btn-secondary text-sm" onClick={() => setParams(Object.fromEntries(sim.params.map((p) => [p.key, initial?.[p.key] ?? p.value])))}>{t("Reset")}</button>
      </div>
      <div className="space-y-3">
        <canvas ref={canvas} width={640} height={320} className="card w-full p-0 text-stone-900 dark:text-stone-100" aria-label={fill(t("%s drawing"), t(sim.title))} />
        <dl className="grid gap-2 sm:grid-cols-3" data-testid="sim-results">
          {result?.outputs.map((o) => <div key={o.key + o.unit} className="card"><dt className="muted text-xs">{t(o.label)}</dt><dd className="text-lg font-semibold">{o.text ? (t(o.text) !== o.text ? t(o.text) : o.text.split(", ").map(t).join(", ")) : fmt(o.value, o.unit)}</dd></div>)}
        </dl>
        <p className="muted text-xs">{t("Model:")}{" "}{t(sim.model)}</p>
      </div>
    </div>
  );
}

function drawSim(ctx: CanvasRenderingContext2D, key: string, p: Record<string, number>, t: number, w: number, h: number) {
  const line = (x1: number, y1: number, x2: number, y2: number) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  const dot = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
  switch (key) {
    case "pendulum": {
      const L = p.length, g = p.gravity, th0 = (p.angle * Math.PI) / 180;
      const th = th0 * Math.cos(Math.sqrt(g / L) * t);
      const scale = (h - 50) / 5, px = w / 2, py = 20;
      const bx = px + L * scale * Math.sin(th), by = py + L * scale * Math.cos(th);
      line(px - 40, py, px + 40, py); line(px, py, bx, by); dot(bx, by, 10);
      ctx.fillText(`t = ${t.toFixed(1)} s`, 10, h - 10);
      break;
    }
    case "projectile": {
      const r = runSim("projectile", p)!;
      const range = r.outputs.find((o) => o.key === "range")!.value ?? 1, top = r.outputs.find((o) => o.key === "maxHeight")!.value ?? 1, tf = r.outputs.find((o) => o.key === "time")!.value ?? 1;
      const sx = (w - 40) / Math.max(range, 1), sy = (h - 40) / Math.max(top, 1), s = Math.min(sx, sy);
      const vx = p.speed * Math.cos((p.angle * Math.PI) / 180), vy = p.speed * Math.sin((p.angle * Math.PI) / 180);
      const X = (x: number) => 20 + x * s, Y = (y: number) => h - 20 - y * s;
      line(0, Y(0), w, Y(0));
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) { const tt = (tf * i) / 60; const x = vx * tt, y = p.height + vy * tt - 0.5 * p.gravity * tt * tt; if (i) ctx.lineTo(X(x), Y(y)); else ctx.moveTo(X(x), Y(y)); }
      ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
      const tt = t % (tf + 1), tc = Math.min(tt, tf);
      dot(X(vx * tc), Y(p.height + vy * tc - 0.5 * p.gravity * tc * tc), 6);
      break;
    }
    case "circuit": {
      const series = p.parallel === 0;
      const L = 80, R = w - 80, T = 60, B = h - 60, mid = (L + R) / 2;
      line(L, T, L, B); line(L, B, R, B); line(R, B, R, T);
      ctx.fillText(`${p.voltage} V`, L - 50, (T + B) / 2);
      line(L - 12, (T + B) / 2 - 10, L + 12, (T + B) / 2 - 10); line(L - 6, (T + B) / 2 + 2, L + 6, (T + B) / 2 + 2);
      const box = (x: number, y: number, label: string) => { ctx.strokeRect(x - 30, y - 10, 60, 20); ctx.fillText(label, x - 25, y - 16); };
      if (series) { line(L, T, mid - 90, T); box(mid - 60, T, `${p.r1} Ω`); line(mid - 30, T, mid + 30, T); box(mid + 60, T, `${p.r2} Ω`); line(mid + 90, T, R, T); }
      else { line(L, T, R, T); line(mid - 80, T, mid - 80, T + 70); line(mid + 80, T, mid + 80, T + 70); line(mid - 80, T + 70, mid - 30, T + 70); box(mid, T + 70, `${p.r1} Ω`); line(mid + 30, T + 70, mid + 80, T + 70); box(mid, T, `${p.r2} Ω`); }
      const I = runSim("circuit", p)!.outputs.find((o) => o.key === "current")!.value ?? 0;
      const k = ((t * Math.min(I, 1) * 120) % 40);
      for (let x = L + k; x < R; x += 40) dot(x, B, 3);
      break;
    }
    case "waves": {
      const mid = h / 2, k = (2 * Math.PI) / p.wavelength, om = 2 * Math.PI * p.frequency, sx = (w - 20) / 10, sy = (h / 2 - 20) / 2;
      line(10, mid, w - 10, mid);
      ctx.beginPath();
      for (let px = 0; px <= w - 20; px += 2) { const x = px / sx; const y = p.amplitude * Math.sin(k * x - om * t); if (px) ctx.lineTo(10 + px, mid - y * sy); else ctx.moveTo(10, mid - y * sy); }
      ctx.stroke();
      ctx.fillText("10 m shown", w - 80, h - 10);
      break;
    }
    case "gas": {
      const bw = 80 + (p.volume / 100) * (w - 160), x0 = (w - bw) / 2, T = 40, B = h - 40;
      ctx.strokeRect(x0, T, bw, B - T);
      const n = Math.round(p.moles * 20), sp = Math.sqrt(p.temperature / 300) * 60;
      for (let i = 0; i < n; i++) {
        const seed = (i * 9301 + 49297) % 233280, a = (seed / 233280) * Math.PI * 2;
        const px = ((i * 37) % 97) / 97, py = ((i * 61) % 89) / 89;
        const fx = Math.abs(((px * bw + Math.cos(a) * sp * t) % (2 * bw) + 2 * bw) % (2 * bw) - bw);
        const fy = Math.abs(((py * (B - T) + Math.sin(a) * sp * t) % (2 * (B - T)) + 2 * (B - T)) % (2 * (B - T)) - (B - T));
        dot(x0 + fx, T + fy, 3);
      }
      break;
    }
    case "lens": {
      const axis = h / 2, cx = w / 2, s = (w / 2 - 20) / 200;
      line(0, axis, w, axis); line(cx, 30, cx, h - 30);
      ctx.fillText(p.focal > 0 ? "converging" : "diverging", cx + 6, 40);
      dot(cx - p.focal * s, axis, 3); dot(cx + p.focal * s, axis, 3);
      const ox = cx - p.object * s, oh = 50;
      line(ox, axis, ox, axis - oh); ctx.fillText("object", ox - 20, axis + 16);
      const r = runSim("lens", p)!, v = r.outputs.find((o) => o.key === "image")?.value;
      if (v != null) {
        const ix = cx + v * s, ih = (-v / p.object) * oh;
        if (ix > 0 && ix < w) { ctx.setLineDash(v < 0 ? [4, 4] : []); line(ix, axis, ix, axis - ih); ctx.setLineDash([]); ctx.fillText("image", ix - 18, axis + 30); }
        ctx.globalAlpha = 0.5; line(ox, axis - oh, cx, axis - oh); line(cx, axis - oh, ix, axis - ih); line(ox, axis - oh, ix, axis - ih); ctx.globalAlpha = 1;
      }
      break;
    }
  }
}
