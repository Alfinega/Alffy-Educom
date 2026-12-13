import { MODE_COOKIE, type Mode } from "./theme";

const YEAR = 60 * 60 * 24 * 365;

/** Saves the appearance choice and applies it to the page at once. Shared by the app's picker and the website's switch. */
export function applyMode(m: Mode) {
  document.cookie = `${MODE_COOKIE}=${m}; path=/; max-age=${YEAR}; samesite=lax`;
  const root = document.documentElement;
  root.setAttribute("data-mode", m);
  root.setAttribute("data-theme", m === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : m);
}
