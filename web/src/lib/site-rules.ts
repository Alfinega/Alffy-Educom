/* School website pages builder (C-EDU-086). Pure rules: blocks, slugs and domain names. */

export const BLOCK_TYPES = ["hero", "text", "cards", "button", "contact", "divider"] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
export type Card = { title: string; text: string };
export type Block =
  | { type: "hero"; title: string; subtitle: string; buttonLabel: string; buttonLink: string }
  | { type: "text"; markdown: string }
  | { type: "cards"; cards: Card[] }
  | { type: "button"; label: string; link: string }
  | { type: "contact" }
  | { type: "divider" };
export const PAGE_BLOCKS = 40, PAGES_MAX = 30, TEXT_MAX = 20_000, SHORT_MAX = 200, CARDS_MAX = 6, CARD_TEXT_MAX = 600;
export const HOME = "home";

export const slugRefusal = (slug: string) =>
  !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? "Use small letters, numbers and dashes for the page address, like admissions or term-dates."
    : slug.length > 60 ? "Keep the page address under 60 characters." : null;

/** A link on a page: another page of this site (a slug), or an https / mailto / tel address. Anything else is refused. */
export function linkRefusal(link: string): string | null {
  if (!link) return null;
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(link)) return null;
  if (/^https:\/\/[^\s<>"']+$/i.test(link) || /^mailto:[^\s<>"']+$/i.test(link) || /^tel:[+0-9 ()-]{3,20}$/i.test(link)) return null;
  return "Links can go to another page of the site (its address, like admissions) or start with https://, mailto: or tel:.";
}

const str = (v: unknown, max: number, what: string) => {
  const t = v == null ? "" : String(v);
  if (t.length > max) throw new Error(`${what} can be up to ${max.toLocaleString("en-GB")} characters.`);
  return t;
};

/** Checks the blocks someone saves. Returns tidy blocks or the reason they can't be saved. */
export function cleanBlocks(input: unknown): { ok: true; blocks: Block[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: "The page didn't come through." };
  if (input.length > PAGE_BLOCKS) return { ok: false, error: `A page can have up to ${PAGE_BLOCKS} blocks.` };
  try {
    const blocks = (input as Record<string, unknown>[]).map((b, i): Block => {
      const type = b?.type as BlockType;
      if (!BLOCK_TYPES.includes(type)) throw new Error(`Block ${i + 1} isn't a kind EDUCOM knows.`);
      if (type === "hero") {
        const buttonLink = str(b.buttonLink, 500, "A link");
        const bad = linkRefusal(buttonLink); if (bad) throw new Error(bad);
        return { type, title: str(b.title, SHORT_MAX, "A heading"), subtitle: str(b.subtitle, 500, "A sub-heading"), buttonLabel: str(b.buttonLabel, 60, "A button label"), buttonLink };
      }
      if (type === "text") return { type, markdown: str(b.markdown, TEXT_MAX, "Text") };
      if (type === "cards") {
        if (!Array.isArray(b.cards) || b.cards.length > CARDS_MAX) throw new Error(`A row of cards can have up to ${CARDS_MAX} cards.`);
        return { type, cards: (b.cards as Record<string, unknown>[]).map((c) => ({ title: str(c?.title, SHORT_MAX, "A card title"), text: str(c?.text, CARD_TEXT_MAX, "Card text") })) };
      }
      if (type === "button") {
        const link = str(b.link, 500, "A link"), label = str(b.label, 60, "A button label");
        const bad = linkRefusal(link); if (bad) throw new Error(bad);
        if (!label.trim() || !link) throw new Error("A button needs words and a link.");
        return { type, label, link };
      }
      return { type };
    });
    return { ok: true, blocks };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export const blocksText = (blocks: Block[]) => blocks.map((b) => b.type === "hero" ? `${b.title} ${b.subtitle} ${b.buttonLabel}` : b.type === "text" ? b.markdown : b.type === "cards" ? b.cards.map((c) => `${c.title} ${c.text}`).join(" ") : b.type === "button" ? b.label : "").join(" ");

export const starterBlocks = (schoolName: string): Block[] => [
  { type: "hero", title: schoolName, subtitle: "Welcome to our school.", buttonLabel: "Contact us", buttonLink: "contact" },
  { type: "text", markdown: "## About us\n\nTell families about your school here." },
  { type: "contact" },
];

/* Custom domains. EDUCOM's own hosts are never accepted. */
const OWN = [/(^|\.)alfinega\.com$/, /(^|\.)vercel\.app$/, /(^|\.)vercel\.com$/, /^localhost$/, /(^|\.)educom\./];
export function domainRefusal(raw: string): string | null {
  const d = raw.trim().toLowerCase();
  if (d.length > 253 || !/^(?=.{1,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/.test(d)) return "Type the domain like www.myschool.ac.ug (no https:// and no slashes).";
  if (OWN.some((r) => r.test(d))) return "That address belongs to EDUCOM. Use your school's own domain.";
  return null;
}
export const normaliseDomain = (raw: string) => raw.trim().toLowerCase().replace(/\.$/, "");
/** The TXT record that proves the school controls the domain. */
export const verifyRecordName = (domain: string) => `_educom.${domain}`;
export const verifyRecordValue = (token: string) => `educom-verify=${token}`;
/** Apex domains (two labels, or a known two-part suffix like ac.ug) point with an A record; others with a CNAME. */
export function isApex(domain: string) {
  const parts = domain.split(".");
  const twoPart = /^(ac|co|or|go|ne|sc|com|org|edu|gov)\.[a-z]{2}$/.test(parts.slice(-2).join("."));
  return parts.length === 2 || (twoPart && parts.length === 3);
}
export const DNS_TARGET = { cname: "cname.vercel-dns.com", a: "76.76.21.21" };

/** EDUCOM's own hosts: requests to anything else are a school's custom domain. */
export function isOwnHost(host: string, appHost: string) {
  const h = host.toLowerCase().split(":")[0];
  return h === appHost || h === "localhost" || h === "127.0.0.1" || h.endsWith(".vercel.app") || h.endsWith(".localhost");
}

/** What the DNS lookup found, in words for the school. */
export function dnsVerdict(txt: string[][], token: string): { ok: boolean; result: string } {
  const flat = txt.map((r) => r.join(""));
  if (flat.includes(verifyRecordValue(token))) return { ok: true, result: "The TXT record matches." };
  if (!flat.length) return { ok: false, result: "No TXT record found yet. DNS changes can take up to a day to show." };
  return { ok: false, result: "A TXT record was found but it doesn't match. Copy the value exactly." };
}

