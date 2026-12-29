/* Spreadsheet formulas for the office suite (C-EDU-084). Pure: a grid of raw strings in, a grid of values out.
   Supports numbers, text, =formulas with + - * / ^ & and comparisons, cell references (A1, $A$1), ranges (A1:B3) and
   SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, ROUND, ABS, SQRT, IF, AND, OR, NOT, CONCAT, LEN, UPPER, LOWER. */

export type Value = number | string | boolean;
export const ERR = { ref: "#REF!", div0: "#DIV/0!", cycle: "#CYCLE!", value: "#VALUE!", name: "#NAME?", syntax: "#ERROR!" } as const;
const isErr = (v: unknown): v is string => typeof v === "string" && v.startsWith("#") && (Object.values(ERR) as string[]).includes(v);

export const colName = (c: number) => { let s = ""; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
export function parseRef(ref: string): { r: number; c: number } | null {
  const m = /^\$?([A-Z]{1,2})\$?(\d{1,4})$/.exec(ref.toUpperCase());
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
  return { r: Number(m[2]) - 1, c: c - 1 };
}

type Tok = { t: "num"; v: number } | { t: "str"; v: string } | { t: "ref"; v: string } | { t: "range"; a: string; b: string } | { t: "fn"; v: string } | { t: "op"; v: string } | { t: "(" } | { t: ")" } | { t: "," };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) { const m = /^\d*\.?\d+(?:[eE][+-]?\d+)?/.exec(src.slice(i)); if (!m) throw ERR.syntax; out.push({ t: "num", v: Number(m[0]) }); i += m[0].length; continue; }
    if (ch === '"') { const j = src.indexOf('"', i + 1); if (j < 0) throw ERR.syntax; out.push({ t: "str", v: src.slice(i + 1, j) }); i = j + 1; continue; }
    const word = /^\$?[A-Za-z]{1,2}\$?\d{1,4}(?::\$?[A-Za-z]{1,2}\$?\d{1,4})?|^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i));
    if (word) {
      const w = word[0];
      if (w.includes(":")) { const [a, b] = w.split(":"); out.push({ t: "range", a, b }); }
      else if (parseRef(w) && src[i + w.length] !== "(") out.push({ t: "ref", v: w });
      else if (/^(TRUE|FALSE)$/i.test(w)) out.push({ t: "num", v: /^TRUE$/i.test(w) ? 1 : 0 });
      else out.push({ t: "fn", v: w.toUpperCase() });
      i += w.length; continue;
    }
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "<>"].includes(two)) { out.push({ t: "op", v: two }); i += 2; continue; }
    if ("+-*/^&=<>".includes(ch)) { out.push({ t: "op", v: ch }); i++; continue; }
    if (ch === "(") { out.push({ t: "(" }); i++; continue; }
    if (ch === ")") { out.push({ t: ")" }); i++; continue; }
    if (ch === "," || ch === ";") { out.push({ t: "," }); i++; continue; }
    throw ERR.syntax;
  }
  return out;
}

type Node = { k: "num"; v: number } | { k: "str"; v: string } | { k: "ref"; v: string } | { k: "range"; a: string; b: string } | { k: "call"; f: string; args: Node[] } | { k: "bin"; op: string; l: Node; r: Node } | { k: "neg"; e: Node };

function parse(toks: Tok[]): Node {
  let p = 0;
  const peek = () => toks[p];
  const PREC: Record<string, number> = { "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "&": 2, "+": 3, "-": 3, "*": 4, "/": 4, "^": 5 };
  const primary = (): Node => {
    const t = toks[p++];
    if (!t) throw ERR.syntax;
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "str") return { k: "str", v: t.v };
    if (t.t === "ref") return { k: "ref", v: t.v };
    if (t.t === "range") return { k: "range", a: t.a, b: t.b };
    if (t.t === "op" && t.v === "-") return { k: "neg", e: expr(6) };
    if (t.t === "op" && t.v === "+") return expr(6);
    if (t.t === "(") { const e = expr(0); if (toks[p++]?.t !== ")") throw ERR.syntax; return e; }
    if (t.t === "fn") {
      if (toks[p++]?.t !== "(") throw ERR.name;
      const args: Node[] = [];
      if (peek()?.t !== ")") { for (;;) { args.push(expr(0)); if (peek()?.t === ",") { p++; continue; } break; } }
      if (toks[p++]?.t !== ")") throw ERR.syntax;
      return { k: "call", f: t.v, args };
    }
    throw ERR.syntax;
  };
  const expr = (min: number): Node => {
    let left = primary();
    for (;;) {
      const t = peek();
      if (!t || t.t !== "op" || PREC[t.v] == null) break;
      const prec = PREC[t.v];
      if (prec < min) break;
      p++;
      const right = expr(t.v === "^" ? prec : prec + 1);
      left = { k: "bin", op: t.v, l: left, r: right };
    }
    return left;
  };
  const e = expr(0);
  if (p !== toks.length) throw ERR.syntax;
  return e;
}

export const MAX_ROWS = 1000;
export const MAX_COLS = 26;

/** Whether a typed cell is a number. Phone, index and other long or zero-led numbers stay text, so 0772123456 keeps its zero. */
export const isNumeric = (src: string) => /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(src) && !/^[-+]?0\d/.test(src) && src.replace(/[eE].*$/, "").replace(/\D/g, "").length <= 15;

/** Values for a grid of raw inputs (rows of strings). Text that isn't a number or a formula stays text. */
export function evaluate(raw: string[][]): Value[][] {
  const rows = raw.length, cols = Math.max(0, ...raw.map((r) => r.length));
  const memo = new Map<string, Value>(), busy = new Set<string>();
  const cell = (r: number, c: number): Value => {
    if (r < 0 || c < 0 || r >= MAX_ROWS || c >= MAX_COLS) return ERR.ref;
    const key = `${r},${c}`;
    if (memo.has(key)) return memo.get(key)!;
    if (busy.has(key)) return ERR.cycle;
    busy.add(key);
    const src = (raw[r]?.[c] ?? "").trim();
    let v: Value;
    if (src.startsWith("=")) {
      try { const out = run(parse(tokenize(src.slice(1)))); v = Array.isArray(out) ? ERR.value : out; } catch (e) { v = typeof e === "string" ? e : ERR.syntax; }
    } else if (isNumeric(src)) v = Number(src);
    else v = src;
    busy.delete(key);
    memo.set(key, v);
    return v;
  };
  const range = (a: string, b: string): Value[] => {
    const A = parseRef(a), B = parseRef(b);
    if (!A || !B) throw ERR.ref;
    const out: Value[] = [];
    for (let r = Math.min(A.r, B.r); r <= Math.max(A.r, B.r); r++) for (let c = Math.min(A.c, B.c); c <= Math.max(A.c, B.c); c++) out.push(cell(r, c));
    return out;
  };
  const num = (v: Value): number => {
    if (isErr(v)) throw v;
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (v === "") return 0;
    const n = Number(v);
    if (Number.isNaN(n)) throw ERR.value;
    return n;
  };
  const flat = (args: Node[]): Value[] => args.flatMap((a) => { const v = run(a); return Array.isArray(v) ? v : [v]; });
  const nums = (args: Node[]) => flat(args).filter((v) => { if (isErr(v)) throw v; return typeof v === "number"; }) as number[];
  const truthy = (v: Value) => (typeof v === "string" ? (isErr(v) ? (() => { throw v; })() : v !== "") : num(v) !== 0);
  function run(n: Node): Value | Value[] {
    switch (n.k) {
      case "num": return n.v;
      case "str": return n.v;
      case "ref": { const r = parseRef(n.v); if (!r) throw ERR.ref; const v = cell(r.r, r.c); if (isErr(v)) throw v; return v; }
      case "range": return range(n.a, n.b);
      case "neg": return -num(run(n.e) as Value);
      case "bin": {
        const l = run(n.l), r = run(n.r);
        if (Array.isArray(l) || Array.isArray(r)) throw ERR.value;
        switch (n.op) {
          case "+": return num(l) + num(r);
          case "-": return num(l) - num(r);
          case "*": return num(l) * num(r);
          case "/": { const d = num(r); if (d === 0) throw ERR.div0; return num(l) / d; }
          case "^": return num(l) ** num(r);
          case "&": return `${l}${r}`;
          default: {
            const a = typeof l === "number" && typeof r === "number" ? [l, r] : [String(l).toLowerCase(), String(r).toLowerCase()];
            return n.op === "=" ? a[0] === a[1] : n.op === "<>" ? a[0] !== a[1] : n.op === "<" ? a[0] < a[1] : n.op === ">" ? a[0] > a[1] : n.op === "<=" ? a[0] <= a[1] : a[0] >= a[1];
          }
        }
      }
      case "call": {
        const a = n.args;
        switch (n.f) {
          case "SUM": return nums(a).reduce((x, y) => x + y, 0);
          case "AVERAGE": { const v = nums(a); if (!v.length) throw ERR.div0; return v.reduce((x, y) => x + y, 0) / v.length; }
          case "MIN": { const v = nums(a); return v.length ? Math.min(...v) : 0; }
          case "MAX": { const v = nums(a); return v.length ? Math.max(...v) : 0; }
          case "COUNT": return flat(a).filter((v) => typeof v === "number").length;
          case "COUNTA": return flat(a).filter((v) => v !== "").length;
          case "ROUND": { const x = num(run(a[0]) as Value), d = a[1] ? num(run(a[1]) as Value) : 0; const f = 10 ** d; return Math.round(x * f) / f; }
          case "ABS": return Math.abs(num(run(a[0]) as Value));
          case "SQRT": { const x = num(run(a[0]) as Value); if (x < 0) throw ERR.value; return Math.sqrt(x); }
          case "IF": return truthy(run(a[0]) as Value) ? (a[1] ? run(a[1]) as Value : true) : (a[2] ? run(a[2]) as Value : false);
          case "AND": return flat(a).every(truthy);
          case "OR": return flat(a).some(truthy);
          case "NOT": return !truthy(run(a[0]) as Value);
          case "CONCAT": return flat(a).map((v) => { if (isErr(v)) throw v; return String(v); }).join("");
          case "LEN": return String(run(a[0])).length;
          case "UPPER": return String(run(a[0])).toUpperCase();
          case "LOWER": return String(run(a[0])).toLowerCase();
          default: throw ERR.name;
        }
      }
    }
  }
  const out: Value[][] = [];
  for (let r = 0; r < rows; r++) { const row: Value[] = []; for (let c = 0; c < cols; c++) row.push(cell(r, c)); out.push(row); }
  return out;
}

/** How a value shows in a cell: numbers to at most 10 significant digits, booleans as TRUE/FALSE. */
export const display = (v: Value) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(10)))) : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : v);

/** The evaluated grid as CSV (values, not formulas). */
export function toCsv(values: Value[][]) {
  // Text that starts like a formula gets a leading apostrophe so a spreadsheet program shows it as text (no formula injection).
  return values.map((r) => r.map((v) => { let s = display(v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\n");
}
