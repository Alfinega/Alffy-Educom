/** Appearance choices, stored in cookies so the server renders the right theme with no flash. Shared tokens live in brain. */
export { MODES, ACCENTS, parseMode, parseAccent, type Mode, type Accent } from "@educom/brain/theme";
export const MODE_COOKIE = "educom-theme", ACCENT_COOKIE = "educom-accent", SIDEBAR_COOKIE = "educom-sidebar";
