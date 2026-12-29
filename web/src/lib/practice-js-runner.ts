import type { RunOutput } from "./practice-rules";

const LIMIT_MS = 5000;

// Takes the network and the stores away, so code a student pastes in can't act as them.
export const LOCKDOWN = `
for (const k of ["fetch","XMLHttpRequest","WebSocket","EventSource","importScripts","indexedDB","caches","BroadcastChannel","Worker","WebTransport"]) {
  for (let o = self; o; o = Object.getPrototypeOf(o)) try { delete o[k]; } catch {}
  try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch {}
}`;

// The student's code runs in a worker: away from the page, with no network, and it is stopped if it never ends.
// Every case starts the code afresh, so nothing one case left behind can change the next.
const WORKER = `
const bring = self.importScripts.bind(self), post = self.postMessage.bind(self);
${LOCKDOWN}
const show = (v) => { try { return typeof v === "string" ? v : JSON.stringify(v) ?? String(v); } catch { return String(v); } };
self.onmessage = ({ data: { url, name, inputs } }) => {
  const logs = [];
  let quiet = false;
  const console = { log: (...a) => { if (!quiet && logs.length < 200) logs.push(a.map(show).join(" ").slice(0, 1000)); } };
  console.error = console.warn = console.info = console.debug = console.table = console.log;
  const tell = (e) => {
    const isError = e instanceof Error;
    const line = isError && /student\\.js:(\\d+)/.exec(e.stack ?? "")?.[1];
    return { kind: isError ? e.name : "", said: isError ? e.message : show(e), line: line ? Number(line) : undefined };
  };
  try { bring(url); } catch (e) { return post({ logs, broken: tell(e) }); }
  let first;
  try { first = self.__educom(console); } catch (e) { return post({ logs, failed: tell(e) }); }
  if (!first) return post({ logs, missing: true });
  const outputs = inputs.map((args, i) => {
    try {
      quiet = i > 0;
      const fn = i ? self.__educom(console) : first;
      quiet = false;
      const value = fn(...args);
      if (value === undefined) return { value: null, shown: "nothing. Check that your function returns its answer" };
      if (typeof value === "number" && !Number.isFinite(value)) return { value: null, shown: String(value) };
      if (typeof value === "function" || value instanceof Promise) return { value: null, shown: "a " + (typeof value === "function" ? "function" : "promise") + ", not an answer" };
      const text = JSON.stringify(value);
      return text.length > 100000 ? { value: null, shown: "far too much to show" } : { value: JSON.parse(text) };
    } catch (e) { return { failed: tell(e) }; }
  });
  post({ logs, outputs });
};`;

type Trouble = { kind: string; said: string; line?: number };
type Reply = { logs: string[]; outputs?: (RunOutput & { failed?: Trouble })[]; broken?: Trouble; failed?: Trouble; missing?: boolean };
export type Run = { outputs?: RunOutput[]; logs: string[]; problem?: string };

// Each browser words its errors in its own way, so these look for the parts they share.
const HINTS: [RegExp, string][] = [
  [/^(alert|prompt|confirm|document|window|localStorage) is not defined|can't find variable: (alert|prompt|document|window)/i, "There is no web page here. Give your answer with return, and use console.log to look at a value."],
  [/is not defined|can't find variable/i, "Check the spelling, capital letters too, and that you made it with let or const first."],
  [/before initialization|uninitialized/i, "It is used above the line that makes it. Move that line up."],
  [/assignment to constant|invalid assignment to const|readonly property/i, "A const can't change. Use let for a value that does."],
  [/already been declared|redeclaration|duplicate variable/i, "The name is used twice. Take away let or const the second time, or pick another name."],
  [/of (undefined|null)|(undefined|null) is not an object|is (undefined|null)$|has no properties/i, "The value before the dot or bracket is empty. Check the position or the name you used to reach it."],
  [/is not a function/i, "Check the spelling, and that this kind of value has it."],
  [/is not iterable/i, "Only a list or text can be looped over like this. Check what the value is."],
  [/call stack|too much recursion/i, "The function keeps calling itself. Give it a case where it stops."],
  [/invalid array length|out of memory|allocation/i, "A list or text grew far too big. Look at the loop that fills it."],
];
const SYNTAX: [RegExp, string][] = [
  [/end of (input|script)|missing } |expected token '}'/i, "A bracket or brace was opened and never closed."],
  [/missing \)/i, "Look for a missing ) or comma on this line."],
  [/unterminated|invalid or unexpected token|unexpected EOF/i, "Often a quote that is not closed, or a sign that doesn't belong here."],
  [/unexpected (identifier|string|number)/i, "Often a missing comma, plus sign or bracket just before it."],
  [/assignment/i, "To compare two values, use === and not =."],
];

/** Says where a mistake is and what to look for, in plain words. */
export function explain({ kind, said, line }: Trouble, code: string, syntax = false) {
  if (!kind) return `${line ? `Line ${line}: ` : ""}Your code threw: ${said}`;
  const words = said.replace(/^Uncaught /, "").replace(/^SyntaxError: /, "").replace(/^Failed to execute .*?: /, "").slice(0, 300);
  const lines = code.trimEnd().split("\n").length;
  // The code is wrapped in a function, so an extra brace shows up as a return after the end.
  const extra = syntax && /return/i.test(words) && (line ?? 0) > lines;
  const hint = extra ? "" : [...(syntax ? SYNTAX : []), ...HINTS].find(([test]) => test.test(words))?.[1] ?? (syntax ? "Look for a missing bracket, quote or comma, on this line or the one above." : "");
  const text = extra ? "SyntaxError: There is one } too many." : `${kind}: ${words.replace(/\.$/, "")}.${hint && ` ${hint}`}`;
  return `${line ? (line > lines ? "End of your code: " : `Line ${line}: `) : ""}${text}`;
}

/** Only the browser's own reader knows the line of a syntax error, and it tells it when a worker starts from the code. */
function syntaxLine(url: string) {
  return new Promise<number | undefined>((resolve) => {
    const worker = new Worker(url);
    const done = (line?: number) => { clearTimeout(timer); worker.terminate(); resolve(line || undefined); };
    const timer = setTimeout(done, 1000);
    worker.onerror = (e) => { e.preventDefault(); done(e.lineno); };
  });
}

export async function runCode(code: string, name: string, inputs: unknown[][]): Promise<Run> {
  const link = (text: string) => URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
  // All on the first line, so that line numbers are the student's own.
  const url = link(`self.__educom = function (console) { "use strict"; ${code}\n;return typeof ${name} === "function" ? ${name} : undefined; };\n//# sourceURL=student.js`);
  const start = link(WORKER);
  try {
    const reply = await new Promise<Reply | string>((resolve) => {
      const worker = new Worker(start);
      const finish = (r: Reply | string) => { clearTimeout(timer); worker.terminate(); resolve(r); };
      const timer = setTimeout(() => finish("Your code ran for 5 seconds without finishing. Look for a loop that never ends."), LIMIT_MS);
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = (e) => { e.preventDefault(); finish("Your code stopped this page's JavaScript, most often by filling the memory. Look for a list or text that grows without end."); };
      worker.postMessage({ url, name, inputs });
    });
    if (typeof reply === "string") return { logs: [], problem: reply };
    const { logs, outputs, broken, failed, missing } = reply;
    if (broken) return { logs, problem: explain({ ...broken, line: await syntaxLine(url) }, code, true) };
    if (failed) return { logs, problem: explain(failed, code) };
    if (missing) return { logs, problem: `Keep a function called ${name} in your code.` };
    return { logs, outputs: outputs!.map(({ failed: f, ...out }) => (f ? { error: explain(f, code) } : out)) };
  } finally {
    URL.revokeObjectURL(url);
    URL.revokeObjectURL(start);
  }
}
