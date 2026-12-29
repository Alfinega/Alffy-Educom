import { pollState, resultsVisible, type PollLike } from "./voting";

/* Shared screens (C-EDU-123). Pure rules: what a screen may show, its code, and how secret-ballot totals are held back. */

export const BOARDS = ["voting", "timetable", "announcements", "events"] as const;
export type Board = (typeof BOARDS)[number];
export const BOARD_LABEL: Record<Board, string> = { voting: "Voting", timetable: "Class timetable", announcements: "Announcements", events: "Events" };
export const MAX_DAYS = 366, MAX_SCREEN_DEVICES = 50, MAX_POLLS = 10;

/** Letters and digits that can't be mistaken for one another when read off paper. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 12;
export const showCode = (c: string) => c.replace(/(.{4})(?=.)/g, "$1-");
/** What someone typed, as the code itself, or null if it can't be one. */
export function readCode(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[\s-]+/g, "");
  return c.length === CODE_LENGTH && [...c].every((x) => CODE_ALPHABET.includes(x)) ? c : null;
}

export type ScreenInput = { name: string; streamId: string | null; boards: string[]; pollIds: string[]; until: string; maxDevices: number };
/** Why a screen can't be saved, or null. `today` is the school's day, YYYY-MM-DD. */
export function screenProblem(v: ScreenInput, today: string): string | null {
  if (!v.name.trim()) return "Give the screen a name.";
  if (v.name.trim().length > 60) return "Keep the name under 60 characters.";
  if (!v.boards.length) return "Choose at least one thing to show.";
  if (v.boards.some((b) => !(BOARDS as readonly string[]).includes(b))) return "Choose what to show from the list.";
  if (v.boards.includes("timetable") && !v.streamId) return "Choose the class whose timetable it shows.";
  if (v.pollIds.length > MAX_POLLS) return `Choose up to ${MAX_POLLS} polls.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.until) || Number.isNaN(Date.parse(v.until))) return "Choose the last day it works.";
  if (v.until < today) return "The last day can't be in the past.";
  if ((Date.parse(v.until) - Date.parse(today)) / 86_400_000 > MAX_DAYS) return "A screen can work for up to a year at a time.";
  if (!Number.isInteger(v.maxDevices) || v.maxDevices < 1 || v.maxDevices > MAX_SCREEN_DEVICES) return `Choose from 1 to ${MAX_SCREEN_DEVICES} screens at a time.`;
  return null;
}

export type ScreenState = "on" | "ended" | "revoked";
export const screenState = (x: { expiresAt: Date; revokedAt: Date | null }, now = new Date()): ScreenState => (x.revokedAt ? "revoked" : now >= x.expiresAt ? "ended" : "on");

/** A poll reaches a screen by itself only if students or everyone vote in it. A staff or parents' poll must be picked by hand. */
export function pollOnScreen(p: PollLike & { id: string }, picked: string[], now = new Date()): boolean {
  const st = pollState(p, now);
  if (st === "cancelled") return false;
  if (picked.length) return picked.includes(p.id);
  if (p.audience !== "everyone" && p.audience !== "students") return false;
  return st === "open" || (st === "scheduled" && p.opensAt.getTime() - now.getTime() < 2 * 86_400_000) || (st === "closed" && now.getTime() - p.closesAt.getTime() < 2 * 86_400_000);
}

/** Ballots a secret vote needs before a screen shows its first totals, and between one change and the next. */
export const SECRET_STEP = 5;
export type TallyView = "hidden" | "few" | "held" | "exact";
/** How a poll's totals may appear: not at all, not yet (too few secret ballots), held back in steps, or as they are. */
export function tallyView(p: PollLike & { anonymous: boolean }, total: number, now = new Date()): TallyView {
  if (!resultsVisible(p, now)) return "hidden";
  if (!p.anonymous) return "exact";
  if (total < SECRET_STEP) return "few";
  return pollState(p, now) === "closed" ? "exact" : "held";
}

/** Notices a screen may show: those for the whole school or students, or for its own class. Never staff or parents. */
export const forScreen = (x: { audience: string; streamId: string | null }, streamId: string | null) =>
  x.audience === "all" || x.audience === "students" || (x.audience === "stream" && !!streamId && x.streamId === streamId);

/** Set with Path=/screen, so no other page, action or API route ever sees it. */
export const SCREEN_COOKIE = "educom.screen";
