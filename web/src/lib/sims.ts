/* Science simulations (C-EDU-082). Pure physics and chemistry models: the screens draw them and the API computes them.
   Simple school models, stated on each simulation: no air resistance, small-angle pendulum, ideal gas, thin lens. */

export type Param = { key: string; label: string; unit: string; min: number; max: number; step: number; value: number; options?: { value: number; label: string }[] };
export type Output = { key: string; label: string; unit: string; value: number | null; text?: string };
export type Sim = { key: string; title: string; subject: "Physics" | "Chemistry"; summary: string; model: string; params: Param[] };

export const G_EARTH = 9.81;
const R_GAS = 8.314;
const deg = (d: number) => (d * Math.PI) / 180;
const round = (n: number, dp = 3) => (Number.isFinite(n) ? Math.round(n * 10 ** dp) / 10 ** dp : null);

export const SIMS: Sim[] = [
  { key: "pendulum", title: "Simple pendulum", subject: "Physics", summary: "How length and gravity change the swing.", model: "Small swings, no friction: T = 2π√(L/g).",
    params: [
      { key: "length", label: "Length", unit: "m", min: 0.1, max: 5, step: 0.1, value: 1 },
      { key: "gravity", label: "Gravity", unit: "m/s²", min: 1.6, max: 24.8, step: 0.1, value: G_EARTH },
      { key: "angle", label: "Starting angle", unit: "°", min: 1, max: 30, step: 1, value: 10 },
    ] },
  { key: "projectile", title: "Projectile motion", subject: "Physics", summary: "Launch speed and angle against range and height.", model: "No air resistance; launched from height h above level ground.",
    params: [
      { key: "speed", label: "Launch speed", unit: "m/s", min: 1, max: 100, step: 1, value: 20 },
      { key: "angle", label: "Launch angle", unit: "°", min: 1, max: 89, step: 1, value: 45 },
      { key: "height", label: "Launch height", unit: "m", min: 0, max: 50, step: 1, value: 0 },
      { key: "gravity", label: "Gravity", unit: "m/s²", min: 1.6, max: 24.8, step: 0.1, value: G_EARTH },
    ] },
  { key: "circuit", title: "Ohm's law: two resistors", subject: "Physics", summary: "Current and power with resistors in series or in parallel.", model: "Ideal battery and wires: V = IR, P = VI.",
    params: [
      { key: "voltage", label: "Battery voltage", unit: "V", min: 1, max: 24, step: 0.5, value: 12 },
      { key: "r1", label: "Resistor 1", unit: "Ω", min: 1, max: 1000, step: 1, value: 100 },
      { key: "r2", label: "Resistor 2", unit: "Ω", min: 1, max: 1000, step: 1, value: 200 },
      { key: "parallel", label: "Arrangement", unit: "", min: 0, max: 1, step: 1, value: 0, options: [{ value: 0, label: "Series" }, { value: 1, label: "Parallel" }] },
    ] },
  { key: "waves", title: "Waves", subject: "Physics", summary: "Frequency, wavelength and speed of a wave.", model: "v = fλ, T = 1/f.",
    params: [
      { key: "frequency", label: "Frequency", unit: "Hz", min: 0.5, max: 20, step: 0.5, value: 2 },
      { key: "wavelength", label: "Wavelength", unit: "m", min: 0.1, max: 10, step: 0.1, value: 1.5 },
      { key: "amplitude", label: "Amplitude", unit: "m", min: 0.1, max: 2, step: 0.1, value: 0.5 },
    ] },
  { key: "gas", title: "Ideal gas", subject: "Chemistry", summary: "Pressure of a gas as amount, temperature and volume change.", model: "Ideal gas: PV = nRT, R = 8.314 J/(mol·K).",
    params: [
      { key: "moles", label: "Amount", unit: "mol", min: 0.1, max: 5, step: 0.1, value: 1 },
      { key: "temperature", label: "Temperature", unit: "K", min: 100, max: 1000, step: 5, value: 300 },
      { key: "volume", label: "Volume", unit: "L", min: 1, max: 100, step: 1, value: 24 },
    ] },
  { key: "lens", title: "Converging and diverging lenses", subject: "Physics", summary: "Where the image forms and how big it is.", model: "Thin lens, real is positive: 1/f = 1/u + 1/v, m = v/u. Negative f is a diverging lens.",
    params: [
      { key: "focal", label: "Focal length", unit: "cm", min: -50, max: 50, step: 1, value: 10 },
      { key: "object", label: "Object distance", unit: "cm", min: 1, max: 200, step: 1, value: 30 },
    ] },
];

export const simOf = (key: string) => SIMS.find((s) => s.key === key);

/** Fills missing values with defaults and keeps each within its range. Unknown keys are dropped. */
export function cleanParams(sim: Sim, input: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of sim.params) {
    const n = Number(input[p.key]);
    let v = Number.isFinite(n) ? Math.min(p.max, Math.max(p.min, n)) : p.value;
    if (p.options) v = p.options.some((o) => o.value === v) ? v : p.value;
    out[p.key] = v;
  }
  if (sim.key === "lens" && out.focal === 0) out.focal = sim.params[0].value;
  return out;
}

/** The results for one simulation at the given settings. */
export function runSim(key: string, input: Record<string, unknown>): { params: Record<string, number>; outputs: Output[] } | null {
  const sim = simOf(key);
  if (!sim) return null;
  const p = cleanParams(sim, input);
  const o = (k: string, label: string, unit: string, v: number, text?: string): Output => ({ key: k, label, unit, value: round(v), ...(text ? { text } : {}) });
  switch (key) {
    case "pendulum": {
      const T = 2 * Math.PI * Math.sqrt(p.length / p.gravity);
      const vmax = Math.sqrt(2 * p.gravity * p.length * (1 - Math.cos(deg(p.angle))));
      return { params: p, outputs: [o("period", "Period", "s", T), o("frequency", "Frequency", "Hz", 1 / T), o("maxSpeed", "Fastest speed (at the bottom)", "m/s", vmax)] };
    }
    case "projectile": {
      const vy = p.speed * Math.sin(deg(p.angle)), vx = p.speed * Math.cos(deg(p.angle));
      const t = (vy + Math.sqrt(vy * vy + 2 * p.gravity * p.height)) / p.gravity;
      return { params: p, outputs: [o("time", "Time of flight", "s", t), o("range", "Range", "m", vx * t), o("maxHeight", "Highest point", "m", p.height + (vy * vy) / (2 * p.gravity))] };
    }
    case "circuit": {
      const series = p.parallel === 0;
      const R = series ? p.r1 + p.r2 : (p.r1 * p.r2) / (p.r1 + p.r2);
      const I = p.voltage / R;
      const i1 = series ? I : p.voltage / p.r1, i2 = series ? I : p.voltage / p.r2;
      return { params: p, outputs: [o("resistance", "Total resistance", "Ω", R), o("current", "Current from the battery", "A", I), o("i1", "Current in resistor 1", "A", i1), o("i2", "Current in resistor 2", "A", i2), o("power", "Power", "W", p.voltage * I)] };
    }
    case "waves":
      return { params: p, outputs: [o("speed", "Wave speed", "m/s", p.frequency * p.wavelength), o("period", "Period", "s", 1 / p.frequency)] };
    case "gas": {
      const P = (p.moles * R_GAS * p.temperature) / (p.volume / 1000) / 1000;
      return { params: p, outputs: [o("pressure", "Pressure", "kPa", P), o("atm", "Pressure", "atm", P / 101.325)] };
    }
    case "lens": {
      if (p.object === p.focal) return { params: p, outputs: [{ key: "image", label: "Image distance", unit: "cm", value: null, text: "At infinity: the rays come out parallel, so no image forms." }] };
      const v = 1 / (1 / p.focal - 1 / p.object);
      const m = v / p.object;
      const real = v > 0;
      return { params: p, outputs: [
        o("image", "Image distance", "cm", v), o("magnification", "Magnification", "×", Math.abs(m)),
        { key: "kind", label: "Image", unit: "", value: null, text: `${real ? "Real, on the far side, upside down" : "Virtual, on the same side, upright"}, ${Math.abs(m) > 1 ? "bigger" : Math.abs(m) < 1 ? "smaller" : "the same size"}` },
      ] };
    }
  }
  return null;
}

/* Class activities: a teacher sets a simulation with starting settings and a question; students answer in words. */
export const ACTIVITY_ANSWER_MAX = 2000;
export function activityRefusal(o: { simKey: string; instructions: string; dueOn: string | null; today: string }): string | null {
  if (!simOf(o.simKey)) return "Pick a simulation from the list.";
  if (o.instructions.trim().length < 10) return "Say what students should find out, in at least 10 characters.";
  if (o.instructions.length > 2000) return "Keep the instructions under 2,000 characters.";
  if (o.dueOn && o.dueOn < o.today) return "The due date can't be in the past.";
  return null;
}
export function responseRefusal(o: { answer: string; dueOn: string | null; today: string; closed: boolean }): string | null {
  if (o.closed) return "This activity is closed.";
  if (o.dueOn && o.today > o.dueOn) return "This activity was due on " + o.dueOn + ".";
  const n = o.answer.trim().length;
  if (n < 2) return "Write your answer first.";
  if (n > ACTIVITY_ANSWER_MAX) return `Keep your answer under ${ACTIVITY_ANSWER_MAX.toLocaleString("en-GB")} characters.`;
  return null;
}
