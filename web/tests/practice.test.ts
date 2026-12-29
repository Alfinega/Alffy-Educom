import { before, test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { loadPyodide } from "pyodide";
import { STARTERS } from "../src/lib/practice-starters";
import { SOLUTIONS } from "./fixtures/practice-solutions";
import { HARNESS, pythonParts, PYTHON_SIZES, pythonText } from "../src/lib/practice-python";
import {
  challengeRefusal, closeHint, isProgram, judge, kampalaDay, monthStart, monthlySolved, openCases, parseFunctionCase, publicName, rankBoard, sameOutput, streak, type RunOutput,
} from "../src/lib/practice-rules";

/* Coding practice (C-EDU-112). Every model answer runs in the same Python the students use; JavaScript runs in Node. */
type Reply = { logs: string[]; outputs: RunOutput[] | null; problem: string | null };
let python: (code: string, name: string, inputs: unknown[][]) => Reply;
before(async () => {
  const py = await loadPyodide();
  py.runPython(HARNESS);
  const go = py.globals.get("educom_run");
  python = (code, name, inputs) => JSON.parse(go(code, name, JSON.stringify(inputs)));
});
const javascript = (code: string, name: string, inputs: unknown[][]): RunOutput[] => inputs.map((args) => {
  try { return { value: JSON.parse(JSON.stringify(runInNewContext(`${code}\n;${name}(...args)`, { args: structuredClone(args), console: { log() {} } }, { timeout: 2000 })) ?? "null") }; } catch (e) { return { error: String(e) }; }
});

test("every starter's model answer passes all its checks, and its starting code does not", () => {
  assert.equal(new Set(STARTERS.map((c) => c.slug)).size, STARTERS.length);
  for (const c of STARTERS) {
    const inputs = c.cases.map((x) => x.args);
    const run = (code: string) => (c.language === "python" ? python(code, c.functionName, inputs).outputs ?? [] : javascript(code, c.functionName, inputs));
    assert.deepEqual(judge(c.cases, run(SOLUTIONS[c.slug]), isProgram(c)).map((r) => r.passed), c.cases.map(() => true), c.slug);
    assert.ok(!judge(c.cases, run(c.starterCode), isProgram(c)).every((r) => r.passed), `${c.slug}: starting code passes`);
    assert.equal(challengeRefusal(c), null, c.slug);
    assert.ok(c.cases.some((x) => x.hidden) && c.cases.some((x) => !x.hidden), c.slug);
  }
});

test("a hidden check's answer never reaches the browser, and the starter file holds no model answers", () => {
  for (const c of STARTERS) for (const x of openCases(c.cases)) if (x.hidden) assert.ok(!("expected" in x), c.slug);
  assert.ok(STARTERS.every((c) => !("solution" in c)));
});

test("mistakes in Python give the line and a hint; one run never leaks into the next", () => {
  assert.match(python("def f(a)\n    return a", "f", [[1]]).problem!, /^Line 1: SyntaxError: .*missing colon/);
  assert.match(python("def f(a):\n    return a / 0", "f", [[1]]).outputs![0].error!, /^Line 2: ZeroDivisionError/);
  python("import builtins\nbuiltins.len = lambda x: 99", "", [[""]]);
  assert.equal(python("print(len('abc'))", "", [[""]]).outputs![0].value, "3\n");
  assert.equal(python("a = int(input('First? '))\nprint(a * 2)", "", [["3"], ["x"]]).outputs![0].value, "6\n");
  assert.equal(pythonText([true, null, "a"]), '[True, None, "a"]');
});

test("missing, failed and wrong outputs don't pass", () => {
  const cases = [{ args: [1], expected: 2 }, { args: [2], expected: [1, { a: 2 }], hidden: true }];
  assert.deepEqual(judge(cases, [], false).map((c) => c.passed), [false, false]);
  assert.deepEqual(judge(cases, [{ value: 2, error: "x" }, { value: [1, { a: 2 }] }], false).map((c) => c.passed), [false, true]);
  assert.deepEqual(judge([{ args: ["1"], expected: "1\n2" }], [{ value: "1 \n2\n\n" }], true).map((c) => c.passed), [true]);
  assert.ok(!sameOutput("a b", "a  b"));
  assert.equal(closeHint("total:5", "Total: 5"), "case");
  assert.equal(closeHint("5.0", "5.00"), "decimals");
  assert.equal(closeHint("Total: 6", "Total: 5"), null);
});

test("board: first name and one initial, ties go to whoever got there first", () => {
  assert.equal(publicName("Aisha Namuli Nakato"), "Aisha N.");
  assert.equal(publicName("  Musa "), "Musa");
  const r = rankBoard([{ id: "a", points: 10, solved: 1, last: 5 }, { id: "b", points: 30, solved: 1, last: 9 }, { id: "c", points: 10, solved: 1, last: 2 }]);
  assert.deepEqual(r.map((x) => [x.id, x.place]), [["b", 1], ["c", 2], ["a", 3]]);
});

test("streak and months follow the Kampala day", () => {
  assert.equal(kampalaDay(new Date("2026-12-28T21:30:00Z")), "2026-12-29");
  assert.deepEqual(streak(["2026-12-27", "2026-12-28"], "2026-12-29"), { now: 2, best: 2, today: false });
  assert.deepEqual(streak(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-29"], "2026-12-29"), { now: 1, best: 3, today: true });
  assert.equal(streak(["2026-12-27"], "2026-12-29").now, 0);
  assert.equal(monthStart("2026-12-29").toISOString(), "2026-11-30T21:00:00.000Z");
  const m = monthlySolved([{ solvedAt: new Date("2026-12-31T21:30:00Z") }, { solvedAt: new Date("2026-08-01T00:00:00Z") }, { solvedAt: new Date("2025-01-01T00:00:00Z") }], "2027-01-02");
  assert.deepEqual(m.map((x) => [x.month, x.solved]), [["2026-08", 1], ["2026-09", 0], ["2026-10", 0], ["2026-11", 0], ["2026-12", 0], ["2027-01", 1]]);
});

test("a teacher's own challenge: what is refused", () => {
  const ok = { title: "Add two", prompt: "Read two numbers and print the sum.", language: "python", difficulty: "easy", functionName: "", starterCode: "", cases: [{ args: ["1\n2"], expected: "3" }, { args: ["4\n5"], expected: "9", hidden: true }] };
  assert.equal(challengeRefusal(ok), null);
  for (const bad of [{ title: "a" }, { prompt: "short" }, { language: "php" }, { difficulty: "x" }, { language: "javascript" }, { functionName: "a b" }, { cases: ok.cases.slice(0, 1) }, { cases: ok.cases.map((c) => ({ ...c, hidden: true })) }, { cases: [{ args: ["1"], expected: "" }, ok.cases[1]] }, { cases: [{ args: [1], expected: "1" }, ok.cases[1]] }])
    assert.ok(challengeRefusal({ ...ok, ...bad } as typeof ok), JSON.stringify(bad));
  assert.deepEqual(parseFunctionCase('3, "Aisha", [1, 2]', "true"), { args: [3, "Aisha", [1, 2]], expected: true });
  assert.equal(parseFunctionCase("Aisha", "1"), null);
});

test("Python's parts add up to the whole files", () => {
  for (const [f, size] of Object.entries(PYTHON_SIZES)) assert.equal(pythonParts(f, size).reduce((a, p) => a + p.size, 0), size);
});
