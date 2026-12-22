import { test } from "node:test";
import assert from "node:assert/strict";
import { ERR, colName, display, evaluate, parseRef, toCsv } from "../src/lib/sheet-eval";

test("references and column names", () => {
  assert.deepEqual(parseRef("A1"), { r: 0, c: 0 });
  assert.deepEqual(parseRef("$B$3"), { r: 2, c: 1 });
  assert.deepEqual(parseRef("AA10"), { r: 9, c: 26 });
  assert.equal(parseRef("A0".replace("0", "x")), null);
  assert.equal(colName(0), "A"); assert.equal(colName(25), "Z"); assert.equal(colName(26), "AA");
});

test("arithmetic, precedence, text and comparisons", () => {
  const v = evaluate([["2", "3", "=A1+B1*2", "=(A1+B1)*2", "=-2^2", "=2^3^2", "=A1&\" apples\"", "=A1<B1", "=\"a\"=\"A\""]]);
  assert.deepEqual(v[0], [2, 3, 8, 10, 4, 512, "2 apples", true, true]);
  assert.equal(evaluate([["hello", "=A1"]])[0][1], "hello");
  assert.equal(evaluate([["=1/0"]])[0][0], ERR.div0);
  assert.equal(evaluate([["=1+"]])[0][0], ERR.syntax);
  assert.equal(evaluate([["=FOO(1)"]])[0][0], ERR.name);
  assert.equal(evaluate([["abc", "=A1*2"]])[0][1], ERR.value);
});

test("functions over ranges, like a mark sheet", () => {
  const grid = [["Name", "Test 1", "Test 2", "Total", "Pass?"], ["Amina", "45", "38", "=SUM(B2:C2)", "=IF(D2>=80,\"Yes\",\"No\")"], ["Brian", "30", "42", "=SUM(B2:C2)".replace(/2/g, "3"), "=IF(D3>=80,\"Yes\",\"No\")"], ["Average", "=AVERAGE(B2:B3)", "=ROUND(AVERAGE(C2:C3),1)", "=MAX(D2:D3)", "=COUNT(B2:C3)"]];
  const v = evaluate(grid);
  assert.equal(v[1][3], 83); assert.equal(v[1][4], "Yes");
  assert.equal(v[2][3], 72); assert.equal(v[2][4], "No");
  assert.equal(v[3][1], 37.5); assert.equal(v[3][2], 40); assert.equal(v[3][3], 83); assert.equal(v[3][4], 4);
  assert.equal(evaluate([["", "=AVERAGE(A1:A1)"]])[0][1], ERR.div0);
  assert.equal(evaluate([["=COUNTA(B1:C1)", "x", ""]])[0][0], 1);
  assert.equal(evaluate([["=AND(1,0)", "=OR(1,0)", "=NOT(0)", "=CONCAT(\"a\",1)", "=LEN(\"abc\")", "=UPPER(\"ug\")", "=ABS(-3)", "=SQRT(16)"]])[0].join("|"), "false|true|true|a1|3|UG|3|4");
});

test("cycles and bad references don't hang", () => {
  const v = evaluate([["=B1", "=A1", "=C1+1"]]);
  assert.equal(v[0][0], ERR.cycle); assert.equal(v[0][2], ERR.cycle);
  assert.equal(evaluate([["=ZZ9999"]])[0][0], ERR.ref);
});

test("display and CSV", () => {
  assert.equal(display(0.1 + 0.2), "0.3"); assert.equal(display(true), "TRUE");
  const csv = toCsv([["a,b", "=cmd", 1.5, -2], ["he said \"hi\"", "", true, "@x"]]);
  assert.equal(csv, `"a,b",'=cmd,1.5,-2\n"he said ""hi""",,TRUE,'@x`);
});
