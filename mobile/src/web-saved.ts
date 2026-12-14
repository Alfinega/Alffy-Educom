import { useSyncExternalStore } from "react";
import { data } from "./storage";

/*
 * Offline copies of every EDUCOM screen this person can open (background-save keeps them up to date).
 * savedAt: when everything was last saved. progress: while saving. A request asks for a save right now.
 */
type State = { savedAt: number | null; progress: { saved: number; total: number } | null; failedAt: number | null; requested: number };
let state: State = { savedAt: null, progress: null, failedAt: null, requested: 0 };
const subs = new Set<() => void>();
const emit = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
data.get<number>("webSavedAt").then((v) => emit({ savedAt: v }));

export function setWebSavedAt(v: number | null) {
  void data.set("webSavedAt", v);
  emit({ savedAt: v, progress: null, failedAt: null });
}
export const setSaveProgress = (p: State["progress"]) => emit({ progress: p });
export const setSaveFailed = () => emit({ progress: null, failedAt: Date.now() });
/** Save everything now (the More screen's button). */
export const requestSave = () => emit({ requested: Date.now() });
export const getWebSaved = () => state;
export const getWebSavedAt = () => state.savedAt;
export const useWebSaved = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state, () => state);
export const useWebSavedAt = () => useWebSaved().savedAt;

/** Save again after this long (the screens also refresh their saved copy whenever they're open). */
export const SAVE_EVERY = 30 * 60 * 1000;
