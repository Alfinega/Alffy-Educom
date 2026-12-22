import { createHmac } from "node:crypto";

/* Check codes (C-EDU-046). Each receipt carries a code that only EDUCOM can work out from the payment, so anyone holding
   a receipt can confirm on EDUCOM's site that it is genuine. Crockford's letters leave out I, L, O and U, so a code
   read aloud or copied by hand is hard to get wrong. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A 10-character code for a payment, shown as two groups of five. secret must be a server secret, never sent to a browser. */
export function receiptCode(paymentId: string, secret: string): string {
  const h = createHmac("sha256", secret).update(`educom-receipt:${paymentId}`).digest();
  let bits = 0, value = 0, out = "";
  for (const byte of h) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5 && out.length < 10) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
    if (out.length === 10) break;
  }
  return `${out.slice(0, 5)}-${out.slice(5)}`;
}

/** A code as someone typed it: capitals, no spaces or dashes, and the letters people mix up read as Crockford does. */
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

export const codeMatches = (typed: string, expected: string) => {
  const a = cleanCode(typed), b = cleanCode(expected);
  return a.length === 10 && a === b;
};

/** The server's key for receipt codes, kept apart from sign-in use by the label above. Changing BETTER_AUTH_SECRET changes every code. */
export function receiptSecret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set, so receipt check codes can't be made.");
  return s;
}
