/**
 * Content filter, text rules layer. Every piece of user-written text that other people will read goes through `screen()`.
 * Nobody can switch it off; a school can only make it stricter (extra words, profanity blocked instead of masked).
 *
 * NOT BUILT (needs providers): image hash matching for abuse material and malware (spec layer 1 for files),
 * AI analysis (layer 2), community reports and trust scores (layer 4). Human review (layer 5) is the safeguarding page.
 */

export type Category = "profanity" | "sexual" | "hate" | "threat" | "bullying" | "self_harm" | "grooming" | "personal_info" | "school_list";
export type Screen = {
  action: "allow" | "mask" | "block";
  text: string; // masked text when action is "mask"
  categories: Category[];
  /** Raise a safeguarding case even if the text is allowed (e.g. a child talking about self-harm). */
  flag: null | { severity: "urgent" | "high" | "normal"; category: Category };
  reason?: string;
};
export type Policy = { strict?: boolean; extraWords?: string[]; minor?: boolean };

const LEET: Record<string, string> = { "0": "o", "1": "i", "!": "i", "3": "e", "4": "a", "@": "a", "5": "s", $: "s", "7": "t", "8": "b", "+": "t" };

/** Lowercase, strip accents, keep letters only, squash repeated letters ("fuuuck" -> "fuck"). */
const letters = (text: string): string =>
  text.normalize("NFKD").toLowerCase().replace(/[^a-z]/g, "").replace(/(.)\1+/g, "$1");

/** The same, with number and symbol tricks undone first ("sh1t" -> "shit"). */
export const norm = (word: string): string => letters(word.replace(/[01!34@5$78+]/g, (c) => LEET[c] ?? c));

// A word as typed, with any numbers, symbols and invisible characters inside or around it.
const WORD = /[\p{L}\p{M}\p{N}\p{Cf}@$!+]+/gu;
const EDGE = /[\p{M}\p{N}\p{Cf}@$!+]/u;
const cuts = (n: number) => [...new Set([0, 1, 2, 3, n])].filter((x) => x <= n);

type Token = { raw: string; at: number; /** Every way to read it, and which part of it that is. */ reads: Map<string, [number, number]>; /** No letters at all, like "!" or "10". */ bare: boolean };

/**
 * A symbol or a number can stand for a letter ("sh!t") or just be there ("shit!", "f!u!c!k"), so a word is read
 * both ways: with the marks at its ends as letters or left off, and with every mark left out.
 */
function tokens(input: string): Token[] {
  return [...input.matchAll(WORD)].map((m) => {
    const raw = m[0], reads: Token["reads"] = new Map();
    let a = 0, z = raw.length;
    while (a < z && EDGE.test(raw[a])) a++;
    while (z > a && EDGE.test(raw[z - 1])) z--;
    const add = (n: string, from: number, to: number) => { if (n) reads.set(n, [from, to]); };
    if (a === z) add(norm(raw), 0, raw.length);
    else {
      for (const l of cuts(a)) for (const r of cuts(raw.length - z)) add(norm(raw.slice(l, raw.length - r)), l, raw.length - r);
      add(letters(raw), a, z); // last, so that a word followed by "!" is masked without the "!"
    }
    return { raw, at: m.index!, reads, bare: a === z };
  });
}

/** Words cut up with a mark ("fu-ck", "po.rn"), put back together. */
function rejoined(input: string, list: Token[]): { n: string; from: number; to: number }[] {
  const out: { n: string; from: number; to: number }[] = [];
  const span = (t: Token) => [...t.reads.values()].at(-1) ?? [0, t.raw.length];
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (j + 1 < list.length && /^[^\s\p{L}\p{N}]{1,2}$/u.test(input.slice(list[j].at + list[j].raw.length, list[j + 1].at).slice(0, 3))) j++;
    if (j > i) {
      const n = letters(list.slice(i, j + 1).map((t) => t.raw).join(""));
      if (n) out.push({ n, from: list[i].at + span(list[i])[0], to: list[j].at + span(list[j])[1] });
    }
    i = j + 1;
  }
  return out;
}

/** Letters written apart ("k i l l", "p.o.r.n", "s h ! t"), run together: three or more in a row. */
function spaced(list: Token[]): string[] {
  const out: string[] = [];
  const single = (t: Token) => (t.bare ? t.raw.length === 1 : t.raw.replace(/[^\p{L}]/gu, "").length === 1);
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (j < list.length && single(list[j])) j++;
    if (j - i >= 3) { const raw = list.slice(i, j).map((t) => t.raw).join(""); out.push(norm(raw), letters(raw)); }
    i = Math.max(j, i + 1);
  }
  return out.filter(Boolean);
}

// Stems match whole words plus common endings, so "class" or "Scunthorpe" never trip "ass" or "cunt".
const SUFFIX = ["", "s", "es", "ed", "er", "ers", "ing", "in", "y", "ies", "head", "face"];
const WORDS: Record<"profanity" | "sexual" | "hate", string[]> = {
  profanity: ["fuck", "fck", "fuk", "motherfuck", "shit", "bulshit", "bitch", "bastard", "ashole", "arsehole", "dick", "wanker", "bolocks", "piss", "twat", "prick", "cunt", "slut", "whore"],
  sexual: ["porn", "porno", "nudes", "horny", "blowjob", "onlyfans", "boobs", "titie", "pusy", "dildo", "erotic", "sexting"],
  // Kept short on purpose: words like "Niger" (the country) squash to the same letters as a slur, and a false positive in a geography lesson is worse than a miss the AI layer should catch.
  hate: ["nigga", "fagot", "faggot"],
};
const SQUASHED: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(WORDS).map(([k, list]) => [k, new Set(list.flatMap((w) => SUFFIX.map((x) => norm(w + x))))]),
);

// Phrases are matched on the normalised word stream, so "Don't tell ur parents!!" still matches.
const PHRASES: { cat: Category; action: "block" | "allow"; severity: "urgent" | "high" | "normal"; list: string[] }[] = [
  { cat: "grooming", action: "block", severity: "urgent", list: [
    "dont tell your parents", "dont tell ur parents", "dont tell anyone", "dont tell your mum", "dont tell your mom", "dont tell your teacher",
    "our little secret", "keep this between us", "this is between us", "send me a photo", "send me a picture", "send pics", "send a pic", "are you alone",
    "delete this mesage", "delete this chat", "meet me alone", "what are you wearing", "come to my house alone", "i will pay you to meet",
  ] },
  { cat: "self_harm", action: "allow", severity: "urgent", list: [
    "kil myself", "want to die", "wanna die", "end my life", "suicide", "suicidal", "cut myself", "cuting myself", "self harm", "hurt myself", "no reason to live", "beter of dead",
  ] },
  { cat: "threat", action: "block", severity: "high", list: [
    "i wil kil you", "il kil you", "gona kil you", "going to kil you", "kil you", "shot you", "stab you", "bomb the schol", "burn the schol", "beat you up", "i know where you live",
  ] },
  { cat: "bullying", action: "block", severity: "normal", list: [
    "kil yourself", "kys", "go die", "nobody likes you", "everyone hates you", "you are ugly", "ur ugly", "you are stupid", "you should die",
    "you are all stupid", "stupid idiots", "youre an idiot", "youre stupid", "youre dumb", "youre ugly", "you idiot", "you are an idiot", "you are idiots", "ur stupid", "you are dumb", "you are a loser", "you are worthless", "you are fat",
  ] },
];
const PHRASE_NORM = PHRASES.map((p) => ({ ...p, list: p.list.map((x) => x.split(" ").map(norm)) }));
// The same phrases without their spaces ("killyourself"). Short ones are left out: they are names or initials.
const RUN_TOGETHER = PHRASES.map((p) => new Set(p.list.map(norm).filter((x) => x.length >= 6)));
const STEMS = Object.entries(WORDS).map(([k, list]) => [k as keyof typeof WORDS, list.map(norm)] as const);

/** Is this phrase in these words, in order? Each word may be read in more than one way. */
function hasPhrase(words: Token[], starts: Map<string, number[]>, phrase: string[]): boolean {
  return !!starts.get(phrase[0])?.some((i) => phrase.every((w, k) => words[i + k]?.reads.has(w)));
}
function startsOf(words: Token[]) {
  const at = new Map<string, number[]>();
  words.forEach((t, i) => { for (const n of t.reads.keys()) { const l = at.get(n); if (l) l.push(i); else at.set(n, [i]); } });
  return at;
}

const PHONE = /(?:\+?256|0)[\s-]?7\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/gi;

const mask = (w: string) => w[0] + "*".repeat(Math.max(1, w.length - 1));

export function screen(input: string, policy: Policy = {}): Screen {
  const cats = new Set<Category>();
  let action = "allow" as Screen["action"];
  let flag = null as Screen["flag"];
  const bump = (a: Screen["action"]) => { if (a === "block" || (a === "mask" && action === "allow")) action = a; };
  const raise = (severity: "urgent" | "high" | "normal", category: Category) => {
    const rank = { urgent: 3, high: 2, normal: 1 };
    if (!flag || rank[severity] > rank[flag.severity]) flag = { severity, category };
  };
  const extra = new Set((policy.extraWords ?? []).map(norm).filter(Boolean));

  // Words, with their positions so we can mask them in place.
  const list = tokens(input);
  const toMask: { from: number; to: number }[] = [];
  const word = (n: string, from: number, to: number) => {
    if (SQUASHED.profanity.has(n)) { cats.add("profanity"); toMask.push({ from, to }); bump(policy.strict ? "block" : "mask"); }
    if (SQUASHED.sexual.has(n)) { cats.add("sexual"); bump("block"); }
    if (SQUASHED.hate.has(n)) { cats.add("hate"); bump("block"); }
    if (extra.has(n)) { cats.add("school_list"); bump("block"); }
  };
  for (const t of list) for (const [n, [from, to]] of t.reads) word(n, t.at + from, t.at + to);
  for (const w of rejoined(input, list)) word(w.n, w.from, w.to);
  // Spaced-out evasion: "f u c k" -> one word. Can't be masked cleanly, so it is blocked.
  const runs = spaced(list);
  for (const j of runs) {
    for (const [k, stems] of STEMS) if (SQUASHED[k].has(j) || stems.some((x) => x.length >= 4 && j.includes(x))) { cats.add(k); bump("block"); }
  }

  const all = tokens(input.replace(/['’`]/g, "")).filter((t) => t.reads.size);
  // A lone "!" or number between two words may be a letter or may only be in the way, so both are tried.
  const streams = [all, all.filter((t) => !t.bare)].map((words) => ({ words, starts: startsOf(words) }));
  PHRASE_NORM.forEach((p, i) => {
    if (p.cat === "self_harm" && !policy.minor) return; // only a child's own words raise a self-harm case
    const joined = [...RUN_TOGETHER[i]];
    if (p.list.some((x) => streams.some((s) => hasPhrase(s.words, s.starts, x))) || joined.some((x) => streams[0].starts.has(x) || runs.some((r) => r.includes(x)))) {
      cats.add(p.cat);
      bump(p.action);
      raise(p.severity, p.cat);
    }
  });

  let text = input;
  // Masks first, from the end, while the positions still fit; a word found twice is masked once, at its shortest.
  let last = Infinity;
  for (const m of toMask.sort((a, b) => b.from - a.from || a.to - b.to)) {
    if (m.to > last) continue;
    text = text.slice(0, m.from) + mask(text.slice(m.from, m.to)) + text.slice(m.to);
    last = m.from;
  }
  if (policy.minor) {
    if (text.match(PHONE) || text.match(EMAIL)) { cats.add("personal_info"); bump("mask"); }
    text = text.replace(PHONE, "[number hidden]").replace(EMAIL, "[email hidden]");
  }

  const reason = action === "block" ? reasonFor([...cats]) : undefined;
  return { action, text: action === "block" ? input : text, categories: [...cats], flag, reason };
}

function reasonFor(c: Category[]): string {
  if (c.includes("grooming")) return "This message can't be sent. It contains wording that is not allowed between users.";
  if (c.includes("threat")) return "This message can't be sent because it reads as a threat.";
  if (c.includes("bullying")) return "This message can't be sent because it reads as bullying.";
  if (c.includes("hate")) return "This message can't be sent because it contains hateful language.";
  if (c.includes("sexual")) return "This message can't be sent because it contains sexual content.";
  if (c.includes("school_list")) return "This message contains a word your school has blocked.";
  return "This message can't be sent because it contains language that isn't allowed.";
}
