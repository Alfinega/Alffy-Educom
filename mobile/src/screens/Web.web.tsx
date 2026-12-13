import type { Colors } from "../ui";

/** Desktop opens website pages in their own window (open-web.web.ts), so this screen is never shown there. */
export function Web(_: { c: Colors; url: string; title: string; onClose(): void }) {
  return null;
}
