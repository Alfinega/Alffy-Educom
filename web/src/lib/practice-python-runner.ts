import { HARNESS, PYTHON_BUILD, PYTHON_FILES, PYTHON_SIZES, pythonParts } from "./practice-python";
import { LOCKDOWN, type Run } from "./practice-js-runner";

const LIMIT_MS = 5000;
/** The worker reports broken downloads itself. This is for a browser that goes quiet altogether, and gives a slow phone time to start. */
const SILENCE_MS = 90_000;
const PARTS = Object.entries(PYTHON_SIZES).flatMap(([file, size]) =>
  pythonParts(file, size).map((p) => ({ ...p, file, share: ((file.endsWith(".zip") ? 0.44 : 0.56) * p.size) / size })));
const STORE = `practice-python-${PYTHON_BUILD}`;

// Python lives in a worker that stays open between runs, because starting it is slow.
// The two big files are kept in the browser's own store, so they are downloaded once for each device.
const WORKER = `
let base, store;
const arrived = {};
const tell = (name, part) => { arrived[name] = part; postMessage({ progress: Math.min(0.99, Object.values(arrived).reduce((a, b) => a + b, 0)) }); };

// Fetches one file or part. A connection that breaks or goes quiet gets three more tries before the student hears about it.
async function get(name, size, onBytes = () => {}) {
  for (let go = 0; ; go++) {
    const line = new AbortController();
    let quiet;
    const beat = () => { clearTimeout(quiet); quiet = setTimeout(() => line.abort(), 10000); };
    try {
      beat();
      const reply = await fetch(base + name, { signal: line.signal });
      if (!reply.ok || !reply.body) throw new Error("no file");
      const chunks = [];
      let got = 0;
      for (const reader = reply.body.getReader();;) {
        const { done, value } = await reader.read();
        if (done) break;
        beat();
        chunks.push(value);
        onBytes(got += value.length);
      }
      if (size && got !== size) throw new Error("cut short");
      return await new Blob(chunks).arrayBuffer();
    } catch {
      onBytes(0);
      if (go === 3) throw new Error("download");
      await new Promise((r) => setTimeout(r, 1000 * 2 ** go));
    } finally {
      clearTimeout(quiet);
    }
  }
}

// Each part that arrives is kept at once, so a second visit carries on where the first one stopped.
async function part({ name, size, share }) {
  const kept = store && await store.match(base + name).catch(() => null);
  const bytes = kept ? await kept.arrayBuffer() : await get(name, size, (got) => tell(name, share * got / size));
  if (!kept && store) await store.put(base + name, new Response(bytes)).catch(() => {});
  tell(name, share);
  return bytes;
}

let run;
self.onmessage = async ({ data }) => {
  if (run) {
    try { return postMessage({ id: data.id, result: run(data.code, data.name, JSON.stringify(data.inputs)) }); }
    catch { return postMessage({ id: data.id, crashed: true }); }
  }
  base = data.base;
  let step = "download";
  try {
    store = self.caches ? await caches.open(data.storeName).catch(() => null) : null;
    const files = {}, made = {};
    const jobs = [
      ...data.files.map((name) => async () => { files[base + name] = await get(name); }),
      ...data.parts.map((p) => async () => { made[p.name] = await part(p); }),
    ];
    await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await jobs.shift()(); }));
    for (const file of new Set(data.parts.map((p) => p.file))) {
      files[base + file] = await new Blob(data.parts.filter((p) => p.file === file).map((p) => made[p.name])).arrayBuffer();
    }
    step = "start";
    postMessage({ progress: 1 });
    const type = { wasm: "application/wasm", json: "application/json" };
    self.fetch = async (what) => {
      const url = String(what.url ?? what);
      return new Response(files[url], { status: files[url] ? 200 : 404, headers: { "Content-Type": type[url.split(".").pop()] ?? "application/zip" } });
    };
    // The browser holds these two already, so this asks the connection for nothing.
    const { loadPyodide } = await import(base + "pyodide.mjs");
    const python = await loadPyodide({ indexURL: base });
    for (const url in files) delete files[url];
    python.runPython(data.harness);
    const go = python.globals.get("educom_run");
    ${LOCKDOWN}
    run = go;
    postMessage({ ready: true });
  } catch (error) {
    postMessage({ failed: step, why: String(error) });
  }
};`;

type Engine = { worker: Worker; ready: Promise<void>; onProgress?: (part: number) => void };
let engine: Engine | undefined;
let runs = 0;
let turn: Promise<unknown> = Promise.resolve();

function stop() {
  engine?.worker.terminate();
  engine = undefined;
}

class Failed extends Error {}

function start(onProgress: (part: number) => void) {
  if (engine) {
    engine.onProgress = onProgress;
    return engine;
  }
  const url = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
  const worker = new Worker(url, { type: "module" }); // Python refuses to start in the older kind.
  let silence: ReturnType<typeof setTimeout>;
  const mine: Engine = {
    worker,
    onProgress,
    ready: new Promise((resolve, reject) => {
      let arriving = true;
      const fail = (why: string) => {
        clearTimeout(silence);
        worker.terminate();
        if (engine === mine) engine = undefined;
        reject(new Failed(why === "download"
          ? "Python didn't finish downloading. Check your connection, then press Run again. Your code is still here."
          : "This browser couldn't start Python. Update it, or open this page in a newer Chrome, Edge, Firefox or Safari."));
      };
      const wait = () => {
        clearTimeout(silence);
        silence = setTimeout(() => fail(arriving ? "download" : "start"), SILENCE_MS);
      };
      wait();
      worker.onmessage = ({ data }) => {
        if (data.progress !== undefined) { arriving = data.progress < 1; wait(); mine.onProgress?.(data.progress); }
        if (data.ready) { clearTimeout(silence); URL.revokeObjectURL(url); resolve(); }
        if (data.failed) { console.warn("Python:", data.why); fail(data.failed); }
      };
      worker.onerror = () => fail("start");
    }),
  };
  engine = mine;
  worker.postMessage({
    base: new URL(`/python/${PYTHON_BUILD}/`, location.origin).href, storeName: STORE, harness: HARNESS, files: PYTHON_FILES, parts: PARTS,
  });
  return mine;
}

/** True when this device already holds Python, so the next run downloads nothing. */
export async function pythonIsHere() {
  try {
    if (!("caches" in window)) return false;
    for (const key of await caches.keys()) if (key.startsWith("practice-python-") && key !== STORE) await caches.delete(key);
    return (await (await caches.open(STORE)).keys()).length >= PARTS.length;
  } catch {
    return false;
  }
}

/** Starts Python while the student is still writing, so that Run answers at once. Only for a device that already has it. */
export function warmPython() {
  if (!engine) start(() => {}).ready.catch(() => {});
}

/** Runs the student's code on every input. onProgress goes from 0 to 1 while Python arrives. */
export function runPython(code: string, name: string, inputs: unknown[][], onProgress: (part: number) => void): Promise<Run> {
  if (engine) engine.onProgress = onProgress;
  // One run at a time. A run left behind on another challenge must not use up this one's 5 seconds.
  const mine = turn.then(() => runNow(code, name, inputs, onProgress));
  turn = mine;
  return mine;
}

async function runNow(code: string, name: string, inputs: unknown[][], onProgress: (part: number) => void): Promise<Run> {
  let worker: Worker;
  try {
    const mine = start(onProgress);
    await mine.ready;
    worker = mine.worker;
  } catch (e) {
    return { logs: [], problem: e instanceof Failed ? e.message : "Python could not start. Try again." };
  }
  return new Promise((resolve) => {
    const id = ++runs;
    const again = () => {
      if (engine?.worker === worker) stop();
      warmPython();
    };
    const finish = (run: Run) => {
      clearTimeout(timer);
      worker.removeEventListener("message", hear);
      resolve(run);
    };
    // An answer to an earlier run can still arrive after the student has moved on, so each run has a number.
    const hear = ({ data }: MessageEvent) => {
      if (data.id !== id) return;
      if (data.crashed) {
        again();
        return finish({ logs: [], problem: "Your code stopped Python itself, most often by filling the memory. Look for a list or text that grows without end." });
      }
      const { logs, outputs, problem } = JSON.parse(data.result);
      finish({ logs, outputs: outputs ?? undefined, problem: problem ?? undefined });
    };
    const timer = setTimeout(() => {
      again();
      finish({ logs: [], problem: "Your code ran for 5 seconds without finishing. Look for a loop that never ends." });
    }, LIMIT_MS);
    worker.addEventListener("message", hear);
    worker.postMessage({ id, code, name, inputs });
  });
}
