/* Question bank rules (C-EDU-068), pure so they can be tested without a database. */

export type BankInput = { kind: string; prompt: string; options: string[]; answer: string | null; marks: number };
export type BankQuestion = { kind: "mcq" | "short"; prompt: string; options: string[]; answer: string | null; marks: number };

/** Checks a question and puts it in stored form: for multiple choice the answer becomes the right option's index. */
export function normaliseQuestion(v: BankInput): { ok: true; q: BankQuestion } | { ok: false; error: string } {
  const prompt = v.prompt.trim();
  if (prompt.length < 3) return { ok: false, error: "Write the question" };
  if (prompt.length > 4000) return { ok: false, error: "Keep the question under 4,000 characters" };
  if (!Number.isInteger(v.marks) || v.marks < 1 || v.marks > 50) return { ok: false, error: "Marks are 1 to 50" };
  if (v.kind === "short") return { ok: true, q: { kind: "short", prompt, options: [], answer: v.answer?.trim() || null, marks: v.marks } };
  if (v.kind !== "mcq") return { ok: false, error: "The type is multiple choice or short answer" };
  const options = v.options.map((x) => x.trim()).filter(Boolean);
  if (options.length < 2 || options.length > 6) return { ok: false, error: "A multiple-choice question needs 2 to 6 options, one per line." };
  if (options.some((o) => o.length > 500)) return { ok: false, error: "Keep each option under 500 characters" };
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return { ok: false, error: "Two options are the same" };
  const letter = (v.answer ?? "").trim().toUpperCase();
  const idx = /^[A-F]$/.test(letter) ? letter.charCodeAt(0) - 65 : -1;
  if (idx < 0 || idx >= options.length) return { ok: false, error: "Give the right answer as a letter, e.g. B." };
  return { ok: true, q: { kind: "mcq", prompt, options, answer: String(idx), marks: v.marks } };
}

/** The same question, whatever its spacing, case or punctuation at the ends, so the bank keeps one copy. */
export const promptKey = (prompt: string) => prompt.toLowerCase().replace(/\s+/g, " ").replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "").trim();

/** Words to search for: each must appear in the question or its topic. */
export function matchesSearch(item: { prompt: string; topic: string | null }, search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `${item.prompt} ${item.topic ?? ""}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** How a teacher may treat a bank question: anyone who teaches the subject may use it; its author, the HOD or an admin may remove it. */
export function mayRemove(o: { isAuthor: boolean; isApprover: boolean }) {
  return o.isAuthor || o.isApprover;
}
