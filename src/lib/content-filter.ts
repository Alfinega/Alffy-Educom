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

/** Lowercase, strip accents, undo leetspeak, squash repeated letters ("fuuuck" -> "fuck"). */
export function norm(word: string): string {
  return word
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[01!34@5$78+]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1");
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
const PHRASE_NORM = PHRASES.map((p) => ({ ...p, list: p.list.map((x) => x.split(" ").map(norm).join(" ")) }));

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
  const tokens = [...input.matchAll(/[\p{L}\p{N}@$!+]+/gu)].map((m) => ({ raw: m[0], at: m.index!, n: norm(m[0]) }));
  const toMask: typeof tokens = [];
  for (const t of tokens) {
    if (!t.n) continue;
    if (SQUASHED.profanity.has(t.n)) { cats.add("profanity"); toMask.push(t); bump(policy.strict ? "block" : "mask"); }
    if (SQUASHED.sexual.has(t.n)) { cats.add("sexual"); bump("block"); }
    if (SQUASHED.hate.has(t.n)) { cats.add("hate"); bump("block"); }
    if (extra.has(t.n)) { cats.add("school_list"); bump("block"); }
  }
  // Spaced-out evasion: "f u c k" -> one word. Can't be masked cleanly, so it is blocked.
  const joined = input.match(/(?:\b\p{L}\b[\s.*_-]*){3,}/gu)?.map((x) => norm(x)) ?? [];
  for (const j of joined) {
    for (const k of ["profanity", "sexual", "hate"] as const) if (SQUASHED[k].has(j)) { cats.add(k); bump("block"); }
  }

  const words = [...input.replace(/['’`]/g, "").matchAll(/[\p{L}\p{N}@$!+]+/gu)].map((m) => norm(m[0])).filter(Boolean);
  const stream = ` ${words.join(" ")} `;
  for (const p of PHRASE_NORM) {
    if (p.cat === "self_harm" && !policy.minor) continue; // only a child's own words raise a self-harm case
    if (p.list.some((x) => stream.includes(` ${x} `))) {
      cats.add(p.cat);
      bump(p.action);
      raise(p.severity, p.cat);
    }
  }

  let text = input;
  if (policy.minor) {
    if (text.match(PHONE) || text.match(EMAIL)) { cats.add("personal_info"); bump("mask"); }
    text = text.replace(PHONE, "[number hidden]").replace(EMAIL, "[email hidden]");
  }
  for (const t of toMask.sort((a, b) => b.at - a.at)) text = text.slice(0, t.at) + mask(t.raw) + text.slice(t.at + t.raw.length);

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
