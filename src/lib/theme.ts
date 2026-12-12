/** Appearance choices, stored in cookies so the server renders the right theme with no flash. */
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
export const MODE_COOKIE = "educom-theme", ACCENT_COOKIE = "educom-accent", SIDEBAR_COOKIE = "educom-sidebar";
export const parseMode = (v?: string): Mode => (MODES as readonly string[]).includes(v ?? "") ? (v as Mode) : "system";
export const parseAccent = (v?: string): Accent => ACCENTS.some((a) => a.id === v) ? (v as Accent) : "green";
