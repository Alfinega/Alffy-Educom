/** Pure rules for staff meetings, waiting rooms and breakout rooms in live classes (C-EDU-060). */

export const BREAKOUTS = { min: 2, max: 20 };

export type Seatish = { role: string; canSpeak: boolean; room: number | null };
export type Lessonish = { audience: string; openMic: boolean; breakoutsOpen: boolean };

export const isMeeting = (c: { audience: string }) => c.audience === "staff";

export function roomNames(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `Room ${i + 1}`);
}

/** Problems with opening breakout rooms, or null. */
export function breakoutProblem(count: number, people: number): string | null {
  if (!Number.isInteger(count) || count < BREAKOUTS.min || count > BREAKOUTS.max) return `Choose ${BREAKOUTS.min} to ${BREAKOUTS.max} rooms.`;
  if (people < 1) return "There's no one in the room to put into breakout rooms yet.";
  if (count > people) return `There ${people === 1 ? "is only 1 person" : `are only ${people} people`} to share between ${count} rooms. Choose fewer rooms.`;
  return null;
}

/** Shares people between rooms 1..count as evenly as possible, in a shuffled order. rng is for tests. */
export function splitIntoRooms(userIds: string[], count: number, rng: () => number = Math.random): Map<string, number> {
  const order = [...userIds];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return new Map(order.map((u, i) => [u, (i % count) + 1]));
}

/** Whether a viewer can hear and see a person: always while rooms are closed, otherwise only people in the same room. */
export function sameRoom(viewer: { room: number | null }, target: { room: number | null }, breakoutsOpen: boolean) {
  return !breakoutsOpen || (viewer.room ?? null) === (target.room ?? null);
}

/** Whether a person's microphone counts: hosts, people given the floor, open mic, anyone at a staff meeting, and everyone inside a breakout room. */
export function maySpeak(p: Seatish, c: Lessonish) {
  return p.role === "host" || p.canSpeak || c.openMic || (isMeeting(c) && p.role === "staff") || (c.breakoutsOpen && p.room !== null);
}

/** Whether a person may send their camera: hosts, and staff at a staff meeting. Students send sound only, to save data. */
export function mayVideo(p: { role: string }, c: { audience: string }) {
  return p.role === "host" || (isMeeting(c) && p.role === "staff");
}

/** Which chat messages a viewer sees: their own room's, and hosts' messages to every room (room 0). */
export function messageVisible(msgRoom: number | null, viewerRoom: number | null, breakoutsOpen: boolean) {
  if (msgRoom === 0) return true;
  return (msgRoom ?? null) === (breakoutsOpen ? viewerRoom ?? null : null);
}
