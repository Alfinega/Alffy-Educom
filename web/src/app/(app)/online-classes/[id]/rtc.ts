/**
 * One person's connection to the live lesson: a single RTCPeerConnection to Cloudflare Realtime, with every
 * change (send a track, receive a track, stop one) negotiated through EDUCOM's room API one at a time.
 */

export type Kind = "audio" | "video" | "screen";
export type Post = <T = Record<string, unknown>>(body: Record<string, unknown>) => Promise<T>;
type Sdp = { type: "offer" | "answer"; sdp: string };
export type Remote = { trackName: string; sessionId: string; kind: Kind; mid: string; track: MediaStreamTrack; lastFlow: number };

/** One track's flow over the last few seconds. */
export type Flow = { kbps: number; fps: number | null; level: number | null; lossPct: number; width: number | null };
/** What getStats says about this connection, measured every few seconds. */
export type LinkHealth = {
  /** Round trip to the video service, ms. */
  rttMs: number | null;
  /** The browser's estimate of how fast it can send, kbps. */
  upKbps: number | null;
  /** What this device sent and received since it joined, MB, and the two together. */
  sentMB: number; gotMB: number; usedMB: number;
  /** Receiving right now, kbps, and packet loss %, across all tracks. */
  inKbps: number; inLossPct: number;
  /** Sending right now, kbps. */
  outKbps: number;
  /** This device's microphone level (0 to 1), when it is sending sound. */
  micLevel: number | null;
  sending: Partial<Record<Kind, Flow>>;
  receiving: Partial<Record<Kind, Flow>>;
};

type Seen = { bytes: number; lost: number; got: number; at: number };

export class LessonLink {
  private seen = new Map<string, Seen>();
  private past = { sent: 0, got: 0 };
  /** Data used by earlier connections in this lesson (before a reconnect), MB. */
  carried = 0;
  private pc: RTCPeerConnection;
  private chain: Promise<unknown> = Promise.resolve();
  private session: Promise<string> | null = null;
  private local = new Map<Kind, RTCRtpTransceiver>();
  readonly remote = new Map<string, Remote>();
  private pending = new Set<string>();
  closed = false;

  private deadTimer: ReturnType<typeof setTimeout> | null = null;
  private gone = false;

  /**
   * onDead runs once when this connection can't be used any more (it failed, stayed disconnected, or the video
   * service dropped the session); the room then builds a new one.
   */
  constructor(private post: Post, iceServers: RTCIceServer[], private onChange: () => void, private onDead: () => void = () => undefined) {
    this.pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle" });
    this.pc.addEventListener("connectionstatechange", () => {
      const st = this.pc.connectionState;
      if (st === "failed") this.die();
      else if (st === "disconnected") this.deadTimer ??= setTimeout(() => { if (this.pc.connectionState !== "connected") this.die(); }, 7000);
      else if (st === "connected" && this.deadTimer) { clearTimeout(this.deadTimer); this.deadTimer = null; }
      this.onChange();
    });
  }

  private die() {
    if (this.gone || this.closed) return;
    this.gone = true;
    this.onDead();
  }

  get state() { return this.pc.connectionState; }

  /** Runs one negotiation at a time; a failure doesn't block the ones after it. */
  private run<T>(f: () => Promise<T>): Promise<T> {
    const g = () => f().catch((e: unknown) => {
      if ((e as { code?: string })?.code === "rtc-gone") this.die();
      throw e;
    });
    const next = this.chain.then(g, g);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private ensureSession() {
    this.session ??= this.post<{ sessionId: string }>({ op: "rtc-session" }).then((r) => r.sessionId);
    return this.session;
  }

  sending(kind: Kind) { return this.local.has(kind); }

  publish(kind: Kind, track: MediaStreamTrack) {
    return this.run(async () => {
      if (this.closed) return;
      await this.ensureSession();
      const old = this.local.get(kind);
      if (old && old.currentDirection !== "inactive") { await old.sender.replaceTrack(track); return; }
      const init: RTCRtpTransceiverInit = { direction: "sendonly" };
      // The teacher's camera goes out in two sizes, so each viewer gets the one their data allows.
      if (kind === "video") init.sendEncodings = [
        { rid: "q", scaleResolutionDownBy: 2, maxBitrate: 120_000, maxFramerate: 15 },
        { rid: "h", maxBitrate: 450_000, maxFramerate: 20 },
      ];
      if (kind === "screen") init.sendEncodings = [{ maxBitrate: 350_000, maxFramerate: 5 }];
      if (kind === "audio") init.sendEncodings = [{ maxBitrate: 32_000 }];
      const t = this.pc.addTransceiver(track, init);
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      const r = await this.post<{ answer: Sdp; tracks: { mid: string; ok: boolean }[] }>({ op: "publish", offer: { type: "offer", sdp: offer.sdp }, tracks: [{ mid: t.mid, kind }] });
      await this.pc.setRemoteDescription(r.answer);
      if (!r.tracks.every((x) => x.ok)) throw new Error("Not accepted");
      this.local.set(kind, t);
      this.onChange();
    });
  }

  unpublish(kind: Kind) {
    return this.run(async () => {
      const t = this.local.get(kind);
      if (!t || this.closed) return;
      this.local.delete(kind);
      t.sender.track?.stop();
      await t.sender.replaceTrack(null);
      t.direction = "inactive";
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      const r = await this.post<{ answer?: Sdp }>({ op: "close", mids: [t.mid], offer: { type: "offer", sdp: offer.sdp }, kinds: [kind] });
      if (r.answer) await this.pc.setRemoteDescription(r.answer);
      this.onChange();
    });
  }

  /** Starts receiving these tracks. */
  pull(want: { sessionId: string; trackName: string; kind: Kind; rid?: "h" | "q" }[]) {
    const fresh = want.filter((w) => !this.remote.has(w.trackName) && !this.pending.has(w.trackName));
    if (!fresh.length) return Promise.resolve();
    fresh.forEach((w) => this.pending.add(w.trackName));
    return this.run(async () => {
      try {
        if (this.closed) return;
        await this.ensureSession();
        const r = await this.post<{ offer?: Sdp; tracks: { trackName?: string; mid?: string; sessionId?: string; errorCode?: string }[] }>({
          op: "pull", tracks: fresh.map(({ sessionId, trackName, rid }) => ({ sessionId, trackName, ...(rid ? { rid } : {}) })),
        });
        if (r.offer) {
          await this.pc.setRemoteDescription(r.offer);
          // The video service puts a new picture or voice in the place that an earlier one left. That place was closed
          // on this side, and the offer alone doesn't open it: the answer would say "send nothing" and it would never come.
          for (const place of this.pc.getTransceivers()) if (r.tracks.some((x) => x.mid && x.mid === place.mid && !x.errorCode)) place.direction = "recvonly";
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          await this.post({ op: "renegotiate", answer: { type: "answer", sdp: answer.sdp } });
        }
        for (const t of r.tracks) {
          if (t.errorCode || !t.mid || !t.trackName) continue;
          const w = fresh.find((x) => x.trackName === t.trackName);
          const tr = this.pc.getTransceivers().find((x) => x.mid === t.mid);
          if (w && tr) this.remote.set(w.trackName, { trackName: w.trackName, sessionId: w.sessionId, kind: w.kind, mid: t.mid, track: tr.receiver.track, lastFlow: performance.now() });
        }
        this.onChange();
      } finally {
        fresh.forEach((w) => this.pending.delete(w.trackName));
      }
    });
  }

  /** Stops receiving these tracks (the person left, or this device switched to a lighter setting). */
  unpull(trackNames: string[]) {
    const gone = trackNames.map((n) => this.remote.get(n)).filter((x): x is Remote => !!x);
    if (!gone.length) return Promise.resolve();
    gone.forEach((g) => this.remote.delete(g.trackName));
    this.onChange();
    return this.run(async () => {
      if (this.closed) return;
      const trs = this.pc.getTransceivers().filter((t) => gone.some((g) => g.mid === t.mid));
      trs.forEach((t) => { t.direction = "inactive"; });
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      const r = await this.post<{ answer?: Sdp }>({ op: "close", mids: gone.map((g) => g.mid), offer: { type: "offer", sdp: offer.sdp } });
      if (r.answer) await this.pc.setRemoteDescription(r.answer);
    });
  }

  /** Bigger or smaller teacher video. */
  layer(rid: "h" | "q") {
    const mids = [...this.remote.values()].filter((r) => r.kind === "video").map((r) => r.mid);
    if (!mids.length) return Promise.resolve();
    return this.run(() => this.post({ op: "layer", mids, rid }));
  }

  /** Measures the connection. Call every few seconds: rates are worked out from the previous call. */
  async health(): Promise<LinkHealth> {
    const stats = await this.pc.getStats();
    const kindOfLocal = (mid?: string) => [...this.local.entries()].find(([, t]) => t.mid === mid)?.[0];
    const remoteOf = (mid?: string) => [...this.remote.values()].find((r) => r.mid === mid);
    const now = performance.now();
    const rate = (key: string, bytes: number, lost = 0, got = 0) => {
      const before = this.seen.get(key);
      this.seen.set(key, { bytes, lost, got, at: now });
      if (!before || now <= before.at) return { kbps: 0, lossPct: 0 };
      const dLost = Math.max(0, lost - before.lost), dGot = Math.max(0, got - before.got);
      return { kbps: Math.max(0, ((bytes - before.bytes) * 8) / (now - before.at)), lossPct: dLost + dGot ? (100 * dLost) / (dLost + dGot) : 0 };
    };
    const add = (into: Partial<Record<Kind, Flow>>, kind: Kind, f: Flow) => {
      const o = into[kind];
      into[kind] = o ? { kbps: o.kbps + f.kbps, fps: Math.max(o.fps ?? 0, f.fps ?? 0) || null, level: f.level ?? o.level, lossPct: Math.max(o.lossPct, f.lossPct), width: Math.max(o.width ?? 0, f.width ?? 0) || null } : f;
    };
    const h: LinkHealth = { rttMs: null, upKbps: null, sentMB: 0, gotMB: 0, usedMB: 0, inKbps: 0, inLossPct: 0, outKbps: 0, micLevel: null, sending: {}, receiving: {} };
    let pairId: string | undefined;
    let lostAll = 0, gotAll = 0;
    // Bytes counted three ways (the connection, the network path, and each track); browsers fill in different
    // ones, so the largest is used.
    let tSent = 0, tGot = 0, rtpSent = 0, rtpGot = 0;
    stats.forEach((r) => {
      if (r.type === "transport") {
        tSent += r.bytesSent ?? 0; tGot += r.bytesReceived ?? 0;
        pairId = r.selectedCandidatePairId;
      } else if (r.type === "outbound-rtp") {
        rtpSent += (r.bytesSent ?? 0) + (r.headerBytesSent ?? 0);
        const kind = kindOfLocal(r.mid);
        if (!kind) return;
        const { kbps } = rate(`o:${r.id}`, r.bytesSent ?? 0);
        add(h.sending, kind, { kbps, fps: r.framesPerSecond ?? null, level: null, lossPct: 0, width: r.frameWidth ?? null });
        h.outKbps += kbps;
      } else if (r.type === "inbound-rtp") {
        rtpGot += (r.bytesReceived ?? 0) + (r.headerBytesReceived ?? 0);
        const rem = remoteOf(r.mid);
        if (!rem) return;
        const kind = rem.kind;
        const { kbps, lossPct } = rate(`i:${r.id}`, r.bytesReceived ?? 0, r.packetsLost ?? 0, r.packetsReceived ?? 0);
        // Note when a picture stops arriving, so the room can ask for it again.
        if (kbps > 0.05) rem.lastFlow = now;
        add(h.receiving, kind, { kbps, fps: r.framesPerSecond ?? null, level: r.audioLevel ?? null, lossPct, width: r.frameWidth ?? null });
        h.inKbps += kbps;
        lostAll += r.packetsLost ?? 0; gotAll += r.packetsReceived ?? 0;
      } else if (r.type === "media-source" && r.kind === "audio" && this.local.has("audio")) {
        h.micLevel = r.audioLevel ?? null;
      }
    });
    const pair = pairId ? stats.get(pairId) : [...stats.values()].find((r) => r.type === "candidate-pair" && r.nominated && r.state === "succeeded");
    h.sentMB = Math.max(tSent, pair?.bytesSent ?? 0, rtpSent, this.past.sent) / 1e6;
    h.gotMB = Math.max(tGot, pair?.bytesReceived ?? 0, rtpGot, this.past.got) / 1e6;
    this.past = { sent: h.sentMB * 1e6, got: h.gotMB * 1e6 }; // never goes down when a track is closed
    h.usedMB = h.sentMB + h.gotMB + this.carried;
    if (pair) {
      h.rttMs = pair.currentRoundTripTime != null ? Math.round(pair.currentRoundTripTime * 1000) : null;
      h.upKbps = pair.availableOutgoingBitrate != null ? Math.round(pair.availableOutgoingBitrate / 1000) : null;
    }
    h.inLossPct = rate("loss:all", 0, lostAll, gotAll).lossPct;
    return h;
  }

  /**
   * Pictures (camera or screen) that have brought nothing for this long since they were set up or last flowed.
   * The room drops and asks for them again, which mends a stream the video service lost track of.
   */
  stalled(ms = 8000) {
    const now = performance.now();
    return [...this.remote.values()].filter((r) => r.kind !== "audio" && now - r.lastFlow > ms).map((r) => r.trackName);
  }

  /** Ends the connection. keepTracks leaves the camera and microphone running, to send them on a new one. */
  close(keepTracks = false) {
    this.closed = true;
    if (this.deadTimer) clearTimeout(this.deadTimer);
    if (!keepTracks) this.local.forEach((t) => t.sender.track?.stop());
    this.pc.close();
  }
}
