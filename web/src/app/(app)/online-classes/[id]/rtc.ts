/**
 * One person's connection to the live lesson: a single RTCPeerConnection to Cloudflare Realtime, with every
 * change (send a track, receive a track, stop one) negotiated through EDUCOM's room API one at a time.
 */

export type Kind = "audio" | "video" | "screen";
export type Post = <T = Record<string, unknown>>(body: Record<string, unknown>) => Promise<T>;
type Sdp = { type: "offer" | "answer"; sdp: string };
export type Remote = { trackName: string; sessionId: string; kind: Kind; mid: string; track: MediaStreamTrack };

export class LessonLink {
  private pc: RTCPeerConnection;
  private chain: Promise<unknown> = Promise.resolve();
  private session: Promise<string> | null = null;
  private local = new Map<Kind, RTCRtpTransceiver>();
  readonly remote = new Map<string, Remote>();
  private pending = new Set<string>();
  closed = false;

  constructor(private post: Post, iceServers: RTCIceServer[], private onChange: () => void) {
    this.pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle" });
    this.pc.addEventListener("connectionstatechange", () => this.onChange());
  }

  get state() { return this.pc.connectionState; }

  /** Runs one negotiation at a time; a failure doesn't block the ones after it. */
  private run<T>(f: () => Promise<T>): Promise<T> {
    const next = this.chain.then(f, f);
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
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          await this.post({ op: "renegotiate", answer: { type: "answer", sdp: answer.sdp } });
        }
        for (const t of r.tracks) {
          if (t.errorCode || !t.mid || !t.trackName) continue;
          const w = fresh.find((x) => x.trackName === t.trackName);
          const tr = this.pc.getTransceivers().find((x) => x.mid === t.mid);
          if (w && tr) this.remote.set(w.trackName, { trackName: w.trackName, sessionId: w.sessionId, kind: w.kind, mid: t.mid, track: tr.receiver.track });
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

  close() {
    this.closed = true;
    this.local.forEach((t) => t.sender.track?.stop());
    this.pc.close();
  }
}
