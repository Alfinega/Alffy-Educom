import "server-only";

/**
 * Cloudflare Realtime: the SFU that relays live class video and audio, and TURN for people behind strict
 * networks (common on mobile data). The app secret and TURN key stay on the server; browsers only ever talk
 * to EDUCOM, which checks who may publish or receive what before passing a request on.
 * Docs: https://developers.cloudflare.com/realtime/sfu/api/
 */

const BASE = "https://rtc.live.cloudflare.com/v1";

export const realtimeReady = () => !!(process.env.CF_REALTIME_APP_ID && process.env.CF_REALTIME_APP_TOKEN);

export type Sdp = { type: "offer" | "answer"; sdp: string };
export type TrackResult = { trackName?: string; mid?: string; sessionId?: string; errorCode?: string; errorDescription?: string };
export type SfuReply = { requiresImmediateRenegotiation?: boolean; sessionDescription?: Sdp; tracks?: TrackResult[]; errorCode?: string; errorDescription?: string };

export class RealtimeError extends Error {
  /** The video service has dropped this person's session (their connection died): they must start a new one. */
  constructor(message: string, readonly sessionGone = false) { super(message); }
}

async function sfu<T>(method: "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  if (!realtimeReady()) throw new RealtimeError("Live video isn't set up on this EDUCOM server yet.");
  const res = await fetch(`${BASE}/apps/${process.env.CF_REALTIME_APP_ID}${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.CF_REALTIME_APP_TOKEN}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  const json = (text ? JSON.parse(text) : {}) as T & { errorCode?: string; errorDescription?: string };
  if (!res.ok || json.errorCode) {
    console.error("realtime", method, path.replace(/sessions\/[^/]+/, "sessions/…"), res.status, json.errorCode, json.errorDescription);
    if (res.status === 410 || json.errorCode === "session_error") throw new RealtimeError("The video connection dropped. Reconnecting…", true);
    throw new RealtimeError("The live video service didn't accept that. Try again in a moment.");
  }
  return json;
}

export async function newSession(): Promise<string> {
  const r = await sfu<{ sessionId: string }>("POST", "/sessions/new");
  return r.sessionId;
}

export const publishTracks = (sessionId: string, offer: Sdp, tracks: { mid: string; trackName: string }[]) =>
  sfu<SfuReply>("POST", `/sessions/${sessionId}/tracks/new`, { sessionDescription: offer, tracks: tracks.map((t) => ({ location: "local", ...t })) });

export const pullTracks = (sessionId: string, tracks: { sessionId: string; trackName: string; preferredRid?: "h" | "q" }[]) =>
  sfu<SfuReply>("POST", `/sessions/${sessionId}/tracks/new`, {
    tracks: tracks.map(({ preferredRid, ...t }) => ({ location: "remote", ...t, ...(preferredRid ? { simulcast: { preferredRid, priorityOrdering: "asciibetical", ridNotAvailable: "asciibetical" } } : {}) })),
  });

export const renegotiate = (sessionId: string, answer: Sdp) => sfu<SfuReply>("PUT", `/sessions/${sessionId}/renegotiate`, { sessionDescription: answer });

export const closeTracks = (sessionId: string, mids: string[], offer?: Sdp) =>
  sfu<SfuReply>("PUT", `/sessions/${sessionId}/tracks/close`, offer ? { tracks: mids.map((mid) => ({ mid })), sessionDescription: offer, force: false } : { tracks: mids.map((mid) => ({ mid })), force: true });

export const preferLayer = (sessionId: string, mids: string[], rid: "h" | "q") =>
  sfu<SfuReply>("PUT", `/sessions/${sessionId}/tracks/update`, { tracks: mids.map((mid) => ({ mid, simulcast: { preferredRid: rid } })) });

const STUN_ONLY: RTCIceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:443"] }];

/** Short-lived ICE servers (STUN + TURN) for one person's visit. Falls back to STUN alone if TURN isn't set up. */
export async function iceServers(forUser: string): Promise<RTCIceServer[]> {
  const id = process.env.CF_TURN_KEY_ID, token = process.env.CF_TURN_KEY_TOKEN;
  if (!id || !token) return STUN_ONLY;
  try {
    const res = await fetch(`${BASE}/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: 6 * 3600, customIdentifier: forUser.replace(/-/g, "").slice(0, 32) }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const j = (await res.json()) as { iceServers: RTCIceServer[] };
    return j.iceServers?.length ? j.iceServers : STUN_ONLY;
  } catch (e) {
    console.error("turn credentials failed", e);
    return STUN_ONLY;
  }
}
