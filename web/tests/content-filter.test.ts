import { test } from "node:test";
import assert from "node:assert/strict";
import { screen } from "../src/lib/content-filter";

const child = { minor: true };
const ENDINGS = ["", "!", "!!!", "?", "?!", "!?", ".", "...", ",", "1", "11", "!1", "0", "7", "$", "+", "@", " !", " 1", "!)", "\u{1F621}", "_", "*", "~"];

test("a blocked phrase stays blocked whatever it ends in", () => {
  for (const p of ["I will kill you", "kill yourself", "go die", "send me a photo", "don't tell anyone", "you are stupid", "I know where you live"])
    for (const e of ENDINGS) assert.equal(screen(p + e, child).action, "block", p + e);
});

test("a blocked word stays blocked, and a rude word stays masked, whatever it ends in or starts with", () => {
  for (const e of ENDINGS) {
    assert.equal(screen("porn" + e).action, "block", "porn" + e);
    assert.equal(screen("oh shit" + e).action, "mask", "shit" + e);
    assert.equal(screen("oh shit" + e, { strict: true }).action, "block", "strict shit" + e);
    assert.equal(screen("the gizmo" + e, { extraWords: ["gizmo"] }).action, "block", "gizmo" + e);
  }
  for (const s of ["!porn", "1porn", "+porn+", "$porn$", "!!porn!!"]) assert.equal(screen(s).action, "block", s);
  assert.equal(screen("oh shit!").text, "oh s***!", "only the word is starred, not the mark after it");
  assert.equal(screen("$hit!").action, "mask");
});

test("a child's cry for help raises the alert whatever it ends in, and is never silenced", () => {
  for (const p of ["I want to die", "I want to kill myself", "suicide", "i cut myself", "no reason to live"])
    for (const e of ENDINGS) {
      const r = screen(p + e, child);
      assert.equal(r.flag?.category, "self_harm", p + e);
      assert.equal(r.flag?.severity, "urgent", p + e);
      assert.equal(r.action, "allow", p + e);
    }
  assert.equal(screen("I want to die!").flag, null, "only a child's words open a self-harm case");
});

test("simple ways around the filter don't work", () => {
  const blocked = [
    "k!ll you", "k1ll y0u", "kill ! you", "kill 1 you", "kill... you", "KILL YOU!!", "I.will.kill.you!", "kill_you!", "kill-yourself!", "killyourself!", "kill\u200b you", "ki\u200bll you!", "ki\u00adll you",
    "k i l l y o u", "k.i.l.l y.o.u!", "p o r n", "p.o.r.n!", "p!o!r!n", "p+o+r+n", "p 0 r n", "po-rn", "po.rn!", "p,o,r,n", "f u c k y o u", "s h ! t", "s h 1 t!",
  ];
  for (const s of blocked) assert.equal(screen(s, child).action, "block", s);
  for (const s of ["f!u!c!k", "fu-ck!", "fu.ck", "fu\u200bck", "f1u1c1k", "sh!t!", "5hit!", "(shit!)", "#shit!"]) assert.equal(screen(s).action, "mask", s);
  assert.ok(!/fu.?ck/i.test(screen("oh fu-ck!").text));
});

test("ordinary messages still go through, unchanged", () => {
  const fine = [
    "Good morning class!", "Yes sir!", "I got 10/10!!!", "Well done, you did it!", "Can you hear me?!", "What is 5 + 7 = 12?", "a + b + c = 10", "x! means x factorial", "H2O + CO2", "The answer is A, B, C, D!",
    "S4 A won 3-1!", "My email is not working!", "Teacher, I can't see the board!", "Is it due on 12/01?", "Revise the River Niger, Scunthorpe and class assignments!", "the naked eye can see Venus!", "Push it, then wash-it!",
    "Who killed Julius Caesar?!", "You will kill it in the exam!", "Photosynthesis needs light!", "Take a photo of your work!", "Are you there?!", "Don't tell me the answer!", "The seed will die without water!", "Dice: 1 2 3 4 5 6", "1 3 5 7 8 0 1 4",
    "Webale nnyo, musomesa!", "Asante sana mwalimu!", "Merci beaucoup !", "شكرا جزيلا!", "می\u200cخواهم", "\u{1F468}\u200d\u{1F469}\u200d\u{1F467} family!", "caf\u00e9!", "$5 + $7", "me@home", "P.E. at 2 p.m.", "U.N.E.B. results!", "A B C D E F G",
    "The class passed!", "Assess the assets!", "Shitake mushrooms!", "Mr. Cockburn's sussex essay!", "It is a secret ballot!", "Skill yourself up!", "Will you meet me at school?",
  ];
  for (const s of fine) {
    const r = screen(s, child);
    assert.deepEqual([r.action, r.text, r.flag], ["allow", s, null], s);
  }
  assert.equal(screen("call me 0772 123 456!", child).text, "call me [number hidden]!");
});

test("a very long message is screened quickly", () => {
  for (const s of ["!1".repeat(50_000), "a!1".repeat(30_000), "kill ! ".repeat(15_000), "f u ".repeat(25_000), "k i l ".repeat(15_000), "shit! ".repeat(15_000), "a-".repeat(50_000)]) {
    const t = performance.now();
    screen(s);
    assert.ok(performance.now() - t < 1500, `${s.slice(0, 8)} took ${Math.round(performance.now() - t)} ms`);
  }
});
