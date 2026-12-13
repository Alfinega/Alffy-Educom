/** Appearance choices shared by every EDUCOM app. The web stores them in cookies; mobile and desktop keep them locally. */
export const MODES = ["light", "dark", "system"] as const;
export const ACCENTS = [
  { id: "green", label: "Green", swatch: "#17724a" },
  { id: "blue", label: "Blue", swatch: "#245a96" },
  { id: "purple", label: "Purple", swatch: "#5b3f9e" },
  { id: "maroon", label: "Maroon", swatch: "#8a2335" },
  { id: "amber", label: "Gold", swatch: "#9a5b07" },
] as const;
export type Mode = (typeof MODES)[number];
export type Accent = (typeof ACCENTS)[number]["id"];
export const parseMode = (v?: string): Mode => (MODES as readonly string[]).includes(v ?? "") ? (v as Mode) : "system";
export const parseAccent = (v?: string): Accent => ACCENTS.some((a) => a.id === v) ? (v as Accent) : "green";
export const accentSwatch = (a: Accent) => ACCENTS.find((x) => x.id === a)!.swatch;
