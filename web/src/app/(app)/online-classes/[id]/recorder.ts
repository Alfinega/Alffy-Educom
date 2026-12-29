/**
 * Records the teacher's own side of a lesson (C-EDU-125) and sends it to EDUCOM a few seconds at a time.
 * What goes in is only what `sources` hands over: this device's camera, shared screen and microphone, and the
 * whiteboard. Nobody else's picture or sound is ever connected to it.
 */
export type Sources = { video?: MediaStreamTrack; screen?: MediaStreamTrack; audio?: MediaStreamTrack; board?: HTMLCanvasElement | null; paused: boolean };

const W = 1280, H = 720, FPS = 10, PIECE_MS = 6000;
/** About five minutes of recording may wait on a bad connection before it gives up. */
const MAX_WAITING = 50;
const TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/webm"];

export const canRecord = () => typeof MediaRecorder !== "undefined" && "captureStream" in HTMLCanvasElement.prototype && TYPES.some((x) => MediaRecorder.isTypeSupported(x));

class Refused extends Error {}

export class LessonRecorder {
  private canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  private ctx = this.canvas.getContext("2d", { alpha: false })!;
  private pictures = new Map<"video" | "screen", { track: MediaStreamTrack; el: HTMLVideoElement }>();
  private sound = new AudioContext();
  private out = this.sound.createMediaStreamDestination();
  private mic: { track: MediaStreamTrack; node: MediaStreamAudioSourceNode } | null = null;
  private rec: MediaRecorder | null = null;
  private clock: Worker | null = null;
  private waiting: Blob[] = [];
  private next = 0;
  private sending: Promise<void> = Promise.resolve();
  private id = "";
  private over = false;

  constructor(private url: string, private sources: () => Sources, private onEnd: (why: string | null) => void) {}

  async start() {
    const type = TYPES.find((x) => MediaRecorder.isTypeSupported(x))!;
    await this.sound.resume();
    // Silence that never stops: with the microphone off nothing else feeds the sound, and the recorder would wait for it and keep nothing.
    const quiet = this.sound.createConstantSource();
    quiet.offset.value = 0;
    quiet.connect(this.out);
    quiet.start();
    const { id } = await this.ask({ op: "start", mime: type.split(";")[0] });
    this.id = id!;
    this.draw();
    const stream = new MediaStream([...this.canvas.captureStream(FPS).getVideoTracks(), ...this.out.stream.getAudioTracks()]);
    this.rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 600_000, audioBitsPerSecond: 32_000 });
    this.rec.ondataavailable = (e) => { if (e.data.size) this.queue(e.data); };
    this.rec.onerror = () => void this.stop("error");
    this.rec.start(PIECE_MS);
    this.clock = new Worker("/tick.js");
    this.clock.onmessage = () => this.draw();
  }

  /** Stops, sends what is left, and lets go of everything it was drawing. */
  async stop(why: string | null = null) {
    if (this.over) return;
    this.over = true;
    this.clock?.terminate();
    if (this.rec && this.rec.state !== "inactive") await new Promise<void>((done) => { this.rec!.onstop = () => done(); this.rec!.stop(); });
    this.onEnd(why);
    for (const p of this.pictures.values()) p.el.srcObject = null;
    this.mic?.node.disconnect();
    await this.sound.close().catch(() => undefined);
    await this.sending;
    if (this.id) await this.ask({ op: "stop", id: this.id }).catch(() => undefined);
  }

  private async ask(body: Record<string, unknown>): Promise<{ id?: string }> {
    const res = await fetch(this.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Refused(j.error ?? "Something went wrong. Try again.");
    return j;
  }

  /* ── Sending ── */

  private queue(piece: Blob) {
    this.waiting.push(piece);
    if (this.waiting.length > MAX_WAITING) { this.waiting.length = 0; void this.stop("connection"); return; }
    this.sending = this.sending.then(() => this.send());
  }

  private async send() {
    const piece = this.waiting[0];
    if (!piece) return;
    for (let tries = 0; this.waiting[0] === piece; tries++) {
      try {
        const res = await fetch(`${this.url}?r=${this.id}&n=${this.next}`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: piece });
        if (res.ok) { this.waiting.shift(); this.next++; return; }
        // EDUCOM said no (recording switched off, the lesson over, the limit reached): stop, and say what it said.
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          this.waiting.length = 0;
          const j = await res.json().catch(() => ({}));
          void this.stop(j.error ?? "error");
          return;
        }
      } catch { /* offline: try again below */ }
      // Once stopped, the last pieces get about a minute.
      if (this.over && tries > 8) { this.waiting.length = 0; return; }
      await new Promise((r) => setTimeout(r, Math.min(10_000, 1000 * 2 ** tries)));
    }
  }

  /* ── What the recording shows and hears ── */

  private picture(kind: "video" | "screen", track: MediaStreamTrack | undefined) {
    const have = this.pictures.get(kind);
    const live = track && track.readyState === "live" && track.enabled ? track : undefined;
    if (have && have.track !== live) { have.el.srcObject = null; this.pictures.delete(kind); }
    if (!live) return null;
    let p = this.pictures.get(kind);
    if (!p) {
      const el = document.createElement("video");
      el.muted = true; el.playsInline = true; el.srcObject = new MediaStream([live]);
      void el.play().catch(() => undefined);
      p = { track: live, el };
      this.pictures.set(kind, p);
    }
    return p.el.videoWidth ? p.el : null;
  }

  private hear(track: MediaStreamTrack | undefined) {
    const live = track && track.readyState === "live" ? track : undefined;
    if (this.mic?.track === live) return;
    this.mic?.node.disconnect();
    this.mic = null;
    if (!live) return;
    const node = this.sound.createMediaStreamSource(new MediaStream([live]));
    node.connect(this.out);
    this.mic = { track: live, node };
  }

  private draw() {
    if (this.over) return;
    const s = this.sources(), c = this.ctx;
    // Groups talking in breakout rooms are never recorded: the recording waits.
    if (this.rec?.state === "recording" && s.paused) this.rec.pause();
    if (this.rec?.state === "paused" && !s.paused) this.rec.resume();
    this.hear(s.audio);
    const cam = this.picture("video", s.video), screen = this.picture("screen", s.screen);
    c.fillStyle = s.board ? "#ffffff" : "#1c1917";
    c.fillRect(0, 0, W, H);
    const fit = (el: CanvasImageSource, w: number, h: number, x: number, y: number, bw: number, bh: number) => {
      if (!w || !h) return;
      const k = Math.min(bw / w, bh / h);
      c.drawImage(el, x + (bw - w * k) / 2, y + (bh - h * k) / 2, w * k, h * k);
    };
    const big = s.board ?? screen;
    if (s.board) fit(s.board, s.board.width, s.board.height, 0, 0, W, H);
    else if (screen) fit(screen, screen.videoWidth, screen.videoHeight, 0, 0, W, H);
    if (cam) {
      if (big) fit(cam, cam.videoWidth, cam.videoHeight, W - 250, H - 146, 240, 136);
      else fit(cam, cam.videoWidth, cam.videoHeight, 0, 0, W, H);
    }
  }
}
