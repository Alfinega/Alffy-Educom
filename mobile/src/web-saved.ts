import { useSyncExternalStore } from "react";
import { data } from "./storage";

/*
 * When the website pages were last saved on this device for offline use (by background-save).
 * The website keeps every page this person can open, with its data, so they open offline too.
 */
let savedAt: number | null = null;
const subs = new Set<() => void>();
data.get<number>("webSavedAt").then((v) => { savedAt = v; subs.forEach((f) => f()); });

export function setWebSavedAt(v: number | null) {
  savedAt = v;
  void data.set("webSavedAt", v);
  subs.forEach((f) => f());
}
export const getWebSavedAt = () => savedAt;
export const useWebSavedAt = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => savedAt, () => savedAt);

/** Save again after this long (the website also refreshes them whenever a page is open). */
export const SAVE_EVERY = 30 * 60 * 1000;
