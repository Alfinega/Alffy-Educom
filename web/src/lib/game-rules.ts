/* Learning lab games (C-EDU-081). Pure rules; no database here. */

export const GAME_MIN_QUESTIONS = 3;
export const GAME_MAX_QUESTIONS = 20;
export const GAME_MIN_SECONDS = 10;
export const GAME_MAX_SECONDS = 60;
export const PRACTICE_QUESTIONS = 10;
/** An answer that arrives just after the timer (a slow phone) still counts for this long, at the lowest points. */
export const LATE_GRACE_MS = 1500;

export type Status = "lobby" | "question" | "reveal" | "finished";
export type Step = "start" | "reveal" | "next" | "end";

export type BankMcq = { id: string; kind: string; prompt: string; options: string[]; answer: string | null };

/** The bank's multiple-choice questions that can be played: two or more options and a right answer among them. */
export function playable<T extends BankMcq>(items: T[]): T[] {
  return items.filter((q) => q.kind === "mcq" && q.options.length >= 2 && q.answer != null && /^\d+$/.test(q.answer) && Number(q.answer) < q.options.length);
}

/** A shuffled pick of n playable questions, copied as game questions. `rnd` is injectable for tests. */
export function pickQuestions<T extends BankMcq>(items: T[], n: number, rnd: () => number = Math.random) {
  const pool = playable(items).slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, n).map((q) => ({ prompt: q.prompt, options: q.options, answer: Number(q.answer), bankItemId: q.id }));
}

export function createRefusal(o: { count: number; seconds: number; available: number }): string | null {
  if (!Number.isInteger(o.count) || o.count < GAME_MIN_QUESTIONS || o.count > GAME_MAX_QUESTIONS) return `Pick ${GAME_MIN_QUESTIONS} to ${GAME_MAX_QUESTIONS} questions.`;
  if (!Number.isInteger(o.seconds) || o.seconds < GAME_MIN_SECONDS || o.seconds > GAME_MAX_SECONDS) return `Give ${GAME_MIN_SECONDS} to ${GAME_MAX_SECONDS} seconds a question.`;
  if (o.available < o.count) return o.available === 0
    ? "The question bank has no multiple-choice questions for that choice yet. Add some in the question bank first."
    : `The question bank has only ${o.available} multiple-choice question${o.available === 1 ? "" : "s"} for that choice.`;
  return null;
}

/** Points for a live answer: 1,000 for an instant right answer, falling to 500 at the buzzer; nothing for a wrong one. */
export function points(correct: boolean, ms: number, seconds: number): number {
  if (!correct) return 0;
  const total = seconds * 1000;
  return Math.round(1000 - (500 * Math.min(Math.max(ms, 0), total)) / total);
}

/** What the host's button does next, and why it can't. */
export function stepRefusal(status: Status, step: Step, players: number): string | null {
  if (status === "finished") return "This game has ended.";
  if (step === "end") return null;
  if (step === "start") return status !== "lobby" ? "The game has already started." : players < 1 ? "Wait until at least one player has joined." : null;
  if (step === "reveal") return status !== "question" ? "There is no open question to reveal." : null;
  return status !== "reveal" ? "Reveal the answer before moving on." : null;
}

export function afterStep(status: Status, step: Step, current: number, total: number): { status: Status; current: number } {
  if (step === "end") return { status: "finished", current };
  if (step === "start") return { status: "question", current: 0 };
  if (step === "reveal") return { status: "reveal", current };
  return current + 1 >= total ? { status: "finished", current } : { status: "question", current: current + 1 };
}

export function joinRefusal(o: { status: Status; isStudent: boolean; inClass: boolean; hostIsMe: boolean }): string | null {
  if (o.hostIsMe) return "You are hosting this game.";
  if (!o.isStudent) return "Only students play. Teachers host from the Learning lab.";
  if (o.status === "finished") return "This game has ended.";
  if (!o.inClass) return "This game is for another class.";
  return null;
}

export function answerRefusal(o: { mode: "live" | "practice"; status: Status; index: number; current: number; total: number; choice: number; options: number; already: boolean; ms: number; seconds: number }): string | null {
  if (o.status === "finished") return "This game has ended.";
  if (o.status !== "question" || o.index !== o.current) return "That question is closed.";
  if (o.already) return "You have already answered this question.";
  if (!Number.isInteger(o.choice) || o.choice < 0 || o.choice >= o.options) return "Pick one of the answers.";
  if (o.mode === "live" && o.ms > o.seconds * 1000 + LATE_GRACE_MS) return "Time is up for this question.";
  return null;
}

/** Ranked players, highest score first; ties share a rank. */
export function leaderboard<T extends { score: number; name: string }>(players: T[]): (T & { rank: number })[] {
  const sorted = [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let rank = 0, last = Number.NaN;
  return sorted.map((p, i) => { if (p.score !== last) { rank = i + 1; last = p.score; } return { ...p, rank }; });
}

/** Six digits, never starting with 0 so it reads the same when typed as a number. */
export const gameCode = (rnd: () => number = Math.random) => String(100000 + Math.floor(rnd() * 900000));
