import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { getCtx, type Ctx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { moderate } from "@/lib/moderation";
import { activeSwitches } from "@/lib/safety";
import { findClass, isPresent, seatFor, type OnlineClass, type Seat } from "@/lib/online-classes";
import { breakoutProblem, isMeeting, maySpeak, mayVideo, messageVisible, roomNames, sameRoom, splitIntoRooms } from "@/lib/breakout-rules";
import { beingRecorded, recordingOffered } from "@/lib/lesson-recordings";
import { closeTracks, iceServers, newSession, preferLayer, publishTracks, pullTracks, realtimeReady, RealtimeError, renegotiate } from "@/lib/realtime";

export const dynamic = "force-dynamic";

/**
 * The live room for one online class. The page calls this every few seconds ("beat") to say it is still
 * there, and gets back who is in, raised hands, new chat and whiteboard strokes. Video and sound go through
 * Cloudflare Realtime: every request to it passes through here, so EDUCOM decides who may send and who may
 * receive, and a person's Realtime session can only be used by them.
 */

const sdp = z.object({ type: z.enum(["offer", "answer"]), sdp: z.string().min(10).max(200_000) });
const mid = z.string().min(1).max(10);
const COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#d97706", "#ffffff"];
// Whiteboard shapes: an id the page makes up, a box on the board, and for graphs their ranges, functions and points.
const oid = z.string().regex(/^[a-z0-9]{6,24}$/);
const boardText = z.string().trim().min(1).max(500);
const coord = z.number().min(-1e6).max(1e6);
const box = z.tuple([coord, coord, coord, coord]);
const range = z.tuple([z.number().min(-1e9).max(1e9), z.number().min(-1e9).max(1e9)]).refine(([a, b]) => b > a);
const graph = z.object({ x: range, y: range, fns: z.array(z.string().trim().min(1).max(80)).max(6), pts: z.array(z.number().min(-1e9).max(1e9)).max(400) });

const op = z.discriminatedUnion("op", [
  z.object({ op: z.literal("join") }),
  z.object({
    op: z.literal("beat"), msg: z.number().int().min(0).default(0), stroke: z.number().int().min(0).default(0),
    // How this device's connection is doing, for the teacher's view of who is receiving what.
    health: z.object({
      kbps: z.number().min(0).max(1e6), loss: z.number().min(0).max(100), rtt: z.number().min(0).max(1e5).nullable(),
      sound: z.boolean(), video: z.boolean(), screen: z.boolean(), mb: z.number().min(0).max(1e6), mode: z.enum(["audio", "low", "normal", "teacher"]),
      mic: z.number().min(0).max(1).optional(),
    }).optional(),
  }),
  z.object({ op: z.literal("leave") }),
  z.object({ op: z.literal("hand"), up: z.boolean() }),
  z.object({ op: z.literal("chat"), text: z.string().trim().min(1).max(500) }),
  z.object({ op: z.literal("stroke"), color: z.enum(COLORS), width: z.number().positive().max(1e6), points: z.array(z.number().min(-1e6).max(1e6)).min(2).max(4000) }),
  z.object({ op: z.literal("clear") }),
  z.object({ op: z.literal("undo") }),
  z.object({ op: z.literal("shape"), oid, shape: z.enum(["line", "arrow", "rect", "ellipse", "triangle", "graph", "text"]), color: z.enum(COLORS), width: z.number().positive().max(1e6), box, graph: graph.optional(), text: boardText.optional() }),
  z.object({ op: z.literal("edit"), oid, box: box.optional(), graph: graph.optional(), color: z.enum(COLORS).optional(), width: z.number().positive().max(1e6).optional(), z: z.number().int().min(-1e6).max(1e6).optional(), text: boardText.optional() }),
  z.object({ op: z.literal("delete"), oid }),
  z.object({ op: z.literal("redo") }),
  z.object({ op: z.literal("allow"), userId: z.uuid(), on: z.boolean() }),
  z.object({ op: z.literal("lower"), userId: z.uuid().optional() }),
  z.object({ op: z.literal("remove"), userId: z.uuid() }),
  z.object({ op: z.literal("settings"), chatOn: z.boolean().optional(), openMic: z.boolean().optional(), waitingRoom: z.boolean().optional() }),
  z.object({ op: z.literal("admit"), userId: z.uuid().optional() }),
  z.object({ op: z.literal("deny"), userId: z.uuid() }),
  z.object({ op: z.literal("breakout-open"), count: z.number().int() }),
  z.object({ op: z.literal("breakout-move"), userId: z.uuid(), room: z.number().int().min(1).max(20).nullable() }),
  z.object({ op: z.literal("breakout-visit"), room: z.number().int().min(1).max(20).nullable() }),
  z.object({ op: z.literal("breakout-close") }),
  z.object({ op: z.literal("broadcast"), text: z.string().trim().min(1).max(500) }),
  z.object({ op: z.literal("hide"), messageId: z.number().int() }),
  z.object({ op: z.literal("rtc-session") }),
  z.object({ op: z.literal("publish"), offer: sdp, tracks: z.array(z.object({ mid, kind: z.enum(["audio", "video", "screen"]) })).min(1).max(3) }),
  z.object({ op: z.literal("pull"), tracks: z.array(z.object({ sessionId: z.string().min(8).max(64), trackName: z.string().min(3).max(64), rid: z.enum(["h", "q"]).optional() })).min(1).max(20) }),
  z.object({ op: z.literal("renegotiate"), answer: sdp }),
  z.object({ op: z.literal("close"), mids: z.array(mid).min(1).max(20), offer: sdp.optional(), kinds: z.array(z.enum(["audio", "video", "screen"])).max(3).default([]) }),
  z.object({ op: z.literal("layer"), mids: z.array(mid).min(1).max(20), rid: z.enum(["h", "q"]) }),
]);
type Op = z.infer<typeof op>;

const P = s.onlineClassParticipants;
const me = (c: OnlineClass, ctx: Ctx) => and(eq(P.classId, c.id), eq(P.userId, ctx.user.id));
const fail = (error: string, status = 400, code?: string) => Response.json({ error, ...(code ? { code } : {}) }, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return fail("Not allowed.", 403);
  const ctx = await getCtx();
  if (!ctx) return fail("Please sign in again.", 401);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return fail("Lesson not found", 404);
  const v = op.safeParse(await req.json().catch(() => null));
  if (!v.success) return fail("That request wasn't understood.");
  const c = await findClass(ctx, id.data);
  if (!c) return fail("Lesson not found", 404);
  const seat = await seatFor(ctx, c);
  if (seat.role === "none") return fail(seat.why ?? "This lesson is for another class.", 403);
  try {
    return Response.json(await handle(ctx, c, seat, v.data), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof RealtimeError) return fail(e.message, 409, e.sessionGone ? "rtc-gone" : undefined);
    if (e instanceof UserError) return fail(e.message, 409);
    console.error("online class", v.data.op, e);
    return fail("Something went wrong. Try again.", 500);
  }
}

async function switchedOff(schoolId: string) {
  return (await activeSwitches(schoolId)).some((k) => k.feature === "online_classes" || k.feature === "*");
}

async function handle(ctx: Ctx, c: OnlineClass, seat: Exclude<Seat, { role: "none" }>, o: Op) {
  const host = seat.role === "host";
  const row = await db.query.onlineClassParticipants.findFirst({ where: me(c, ctx) });
  if (row?.removedAt) return { removed: true };
  // Someone in the waiting room can only check in or leave until a host lets them in.
  if (row?.waiting && !row.leftAt && o.op !== "join" && o.op !== "beat" && o.op !== "leave") throw new UserError("The host hasn't let you in yet.");
  const open = !!c.breakouts;
  const lessonRules = { audience: c.audience, openMic: c.openMic, breakoutsOpen: open };
  const needLive = () => { if (c.status !== "live") throw new UserError(c.status === "ended" ? "This lesson has ended." : "This lesson hasn't started yet."); };
  const needRow = () => { if (!row || row.leftAt) throw new UserError("Join the lesson first."); return row; };
  const needHost = () => { if (!host) throw new UserError("Only the teacher can do that."); };
  const needWrite = () => { if (ctx.readOnly) throw new UserError(ctx.readOnly); };

  /**
   * Time in the lesson grows by the gap since the device last checked in, while the lesson is live. Phones and
   * background tabs slow the 3-second check-in to about once a minute, so gaps up to 90 seconds still count;
   * a longer gap means the device was really gone.
   */
  const grow = (live: boolean) => live
    ? sql`${P.secondsIn} + case when now() - ${P.lastSeenAt} < interval '90 seconds' then greatest(0, extract(epoch from now() - ${P.lastSeenAt})::int) else 0 end`
    : P.secondsIn;

  switch (o.op) {
    case "join": {
      needLive();
      if (await switchedOff(ctx.school.id)) throw new UserError("Online classes are switched off right now.");
      // With the waiting room on, newcomers wait to be let in; anyone already let in before goes straight back in.
      await db.insert(P).values({ classId: c.id, userId: ctx.user.id, role: seat.role, studentId: seat.role === "student" ? seat.studentId : null, waiting: c.waitingRoom && !host })
        .onConflictDoUpdate({ target: [P.classId, P.userId], set: { leftAt: null, lastSeenAt: new Date(), rtcSessionId: null, tracks: [] } });
      if (!row) await audit(ctx, "online_class.join", "online_class", c.id, seat.role === "student" && seat.forChild ? { forStudent: seat.studentId } : {});
      return { ok: true, video: realtimeReady(), iceServers: realtimeReady() ? await iceServers(ctx.user.id) : [], ...(await state(ctx, c, host, 0, 0)) };
    }
    case "beat": {
      if (row && !row.leftAt) {
        await db.update(P).set({ secondsIn: grow(c.status === "live"), lastSeenAt: new Date(), ...(o.health ? { health: o.health } : {}) }).where(me(c, ctx));
      }
      return state(ctx, c, host, o.msg, o.stroke);
    }
    case "leave":
      // The last few seconds before leaving count too.
      if (row && !row.leftAt) await db.update(P).set({ secondsIn: grow(c.status === "live"), leftAt: new Date(), tracks: [], handUpAt: null }).where(me(c, ctx));
      return { ok: true };
    case "hand":
      needLive(); needRow();
      await db.update(P).set({ handUpAt: o.up ? new Date() : null }).where(me(c, ctx));
      return { ok: true };
    case "chat": {
      needLive(); needRow(); needWrite();
      if (!c.chatOn && !host) throw new UserError("The teacher has paused the chat.");
      const last = await db.query.onlineClassMessages.findFirst({ where: and(eq(s.onlineClassMessages.classId, c.id), eq(s.onlineClassMessages.userId, ctx.user.id)), orderBy: (m, { desc }) => desc(m.id) });
      if (last && Date.now() - last.createdAt.getTime() < 1500) throw new UserError("Slow down a little.");
      const body = await moderate(ctx, "online class chat", o.text, { minor: seat.role === "student", studentId: seat.role === "student" ? seat.studentId : null });
      await db.insert(s.onlineClassMessages).values({ classId: c.id, userId: ctx.user.id, body, room: open ? row!.room : null });
      return { ok: true };
    }
    case "broadcast": {
      needLive(); needHost(); needRow(); needWrite();
      if (!open) throw new UserError("Breakout rooms aren't open. Use the chat.");
      const body = await moderate(ctx, "online class chat", o.text);
      await db.insert(s.onlineClassMessages).values({ classId: c.id, userId: ctx.user.id, body: `To every room: ${body}`, room: 0 });
      return { ok: true };
    }
    case "admit": {
      needHost();
      await db.update(P).set({ waiting: false }).where(and(eq(P.classId, c.id), eq(P.waiting, true), o.userId ? eq(P.userId, o.userId) : undefined));
      await audit(ctx, "online_class.admit", "online_class", c.id, { userId: o.userId ?? "everyone" });
      return { ok: true };
    }
    case "deny": {
      needHost();
      await db.update(P).set({ waiting: false, removedAt: new Date(), tracks: [] }).where(and(eq(P.classId, c.id), eq(P.userId, o.userId), eq(P.waiting, true)));
      await audit(ctx, "online_class.deny", "online_class", c.id, { userId: o.userId });
      return { ok: true };
    }
    case "breakout-open": {
      needLive(); needHost();
      if (open) throw new UserError("Breakout rooms are already open. Close them first.");
      const now = Date.now();
      const everyone = await db.select().from(P).where(and(eq(P.classId, c.id), isNull(P.removedAt), eq(P.waiting, false), ne(P.role, "host")));
      const present = everyone.filter((p) => isPresent(p, now)).map((p) => p.userId);
      const problem = breakoutProblem(o.count, present.length);
      if (problem) throw new UserError(problem);
      const rooms = splitIntoRooms(present, o.count);
      await db.transaction(async (tx) => {
        for (const [userId, room] of rooms) await tx.update(P).set({ room, handUpAt: null }).where(and(eq(P.classId, c.id), eq(P.userId, userId)));
        await tx.update(P).set({ room: null }).where(and(eq(P.classId, c.id), eq(P.role, "host")));
        await tx.update(s.onlineClasses).set({ breakouts: { names: roomNames(o.count), openedAt: new Date().toISOString() } }).where(eq(s.onlineClasses.id, c.id));
      });
      await audit(ctx, "online_class.breakouts_open", "online_class", c.id, { rooms: o.count, people: present.length });
      return { ok: true };
    }
    case "breakout-move": {
      needLive(); needHost();
      if (!c.breakouts) throw new UserError("Breakout rooms aren't open.");
      if (o.room !== null && o.room > c.breakouts.names.length) throw new UserError("That room doesn't exist.");
      const target = await db.query.onlineClassParticipants.findFirst({ where: and(eq(P.classId, c.id), eq(P.userId, o.userId)) });
      if (!target || target.role === "host" || target.removedAt || target.waiting) throw new UserError("That person isn't in this lesson.");
      await db.update(P).set({ room: o.room, ...(o.room === null ? stripAudio(target, lessonRules) : {}) }).where(and(eq(P.classId, c.id), eq(P.userId, o.userId)));
      return { ok: true };
    }
    case "breakout-visit": {
      needLive(); needHost(); needRow();
      if (o.room !== null && (!c.breakouts || o.room > c.breakouts.names.length)) throw new UserError("That room doesn't exist.");
      await db.update(P).set({ room: o.room }).where(me(c, ctx));
      return { ok: true };
    }
    case "breakout-close": {
      needHost();
      if (!open) return { ok: true };
      await db.update(s.onlineClasses).set({ breakouts: null }).where(eq(s.onlineClasses.id, c.id));
      const all = await db.select().from(P).where(eq(P.classId, c.id));
      const after = { ...lessonRules, breakoutsOpen: false };
      for (const p of all) {
        await db.update(P).set({ room: null, ...stripAudio({ ...p, room: null }, after) }).where(and(eq(P.classId, c.id), eq(P.userId, p.userId)));
      }
      await audit(ctx, "online_class.breakouts_close", "online_class", c.id);
      return { ok: true };
    }
    case "stroke":
      needLive(); needHost(); needRow();
      // The page already trims decimals to what its zoom needs; this only caps them.
      return { ok: true, id: await addStroke(c.id, { kind: "pen", color: o.color, width: o.width, points: o.points.map((n) => Math.round(n * 1e12) / 1e12) }) };
    case "shape":
    case "edit":
    case "delete": {
      needLive(); needHost();
      const { op, ...rest } = o;
      // Words on the board go through the same filter as the chat.
      if ("text" in rest && rest.text) rest.text = await moderate(ctx, "online class whiteboard", rest.text);
      return { ok: true, id: await addStroke(c.id, { kind: op, ...rest }) };
    }
    case "clear":
    case "undo":
    case "redo":
      // Undo and redo are kept in the board's log like strokes, so everyone replays them the same way.
      needLive(); needHost();
      return { ok: true, id: await addStroke(c.id, { kind: o.op }) };
    case "allow": {
      needLive(); needHost();
      const target = await db.query.onlineClassParticipants.findFirst({ where: and(eq(P.classId, c.id), eq(P.userId, o.userId)) });
      if (!target || target.role === "host") throw new UserError("That person isn't a student in this lesson.");
      await db.update(P).set(o.on ? { canSpeak: true, handUpAt: null } : { canSpeak: false, tracks: target.tracks.filter((t) => t.kind !== "audio") })
        .where(and(eq(P.classId, c.id), eq(P.userId, o.userId)));
      return { ok: true };
    }
    case "lower":
      needHost();
      await db.update(P).set({ handUpAt: null }).where(o.userId ? and(eq(P.classId, c.id), eq(P.userId, o.userId)) : eq(P.classId, c.id));
      return { ok: true };
    case "remove": {
      needHost();
      if (o.userId === ctx.user.id) throw new UserError("You can't remove yourself.");
      await db.update(P).set({ removedAt: new Date(), tracks: [], canSpeak: false, handUpAt: null }).where(and(eq(P.classId, c.id), eq(P.userId, o.userId), ne(P.role, "host")));
      await audit(ctx, "online_class.remove", "online_class", c.id, { userId: o.userId });
      return { ok: true };
    }
    case "settings": {
      needHost();
      const set: Partial<OnlineClass> = {};
      if (o.chatOn !== undefined) set.chatOn = o.chatOn;
      if (o.openMic !== undefined) set.openMic = o.openMic;
      if (o.waitingRoom !== undefined) set.waitingRoom = o.waitingRoom;
      if (Object.keys(set).length) await db.update(s.onlineClasses).set(set).where(eq(s.onlineClasses.id, c.id));
      // Switching the waiting room off lets in everyone who was waiting.
      if (o.waitingRoom === false) await db.update(P).set({ waiting: false }).where(and(eq(P.classId, c.id), eq(P.waiting, true)));
      if (o.openMic === false) {
        // Microphones that were only on because of open mic go off again.
        const quiet = await db.select().from(P).where(and(eq(P.classId, c.id), ne(P.role, "host"), eq(P.canSpeak, false)));
        const after = { ...lessonRules, openMic: false };
        for (const p of quiet) if (p.tracks.some((t) => t.kind === "audio") && !maySpeak(p, after)) await db.update(P).set({ tracks: p.tracks.filter((t) => t.kind !== "audio") }).where(and(eq(P.classId, c.id), eq(P.userId, p.userId)));
      }
      return { ok: true };
    }
    case "hide":
      needHost();
      await db.update(s.onlineClassMessages).set({ hiddenAt: new Date() }).where(and(eq(s.onlineClassMessages.classId, c.id), eq(s.onlineClassMessages.id, o.messageId)));
      await audit(ctx, "online_class.hide_message", "online_class", c.id, { messageId: o.messageId });
      return { ok: true };

    /* ── Video and sound (Cloudflare Realtime) ── */
    case "rtc-session": {
      needLive(); needRow();
      const sessionId = await newSession();
      await db.update(P).set({ rtcSessionId: sessionId, tracks: [] }).where(me(c, ctx));
      return { sessionId };
    }
    case "publish": {
      needLive();
      const r = needRow();
      if (!r.rtcSessionId) throw new UserError("Connect first.");
      for (const t of o.tracks) {
        if (host) continue;
        if (t.kind === "screen") throw new UserError(isMeeting(c) ? "Only the host shares a screen." : "Only the teacher shares a screen.");
        if (t.kind === "video" && !mayVideo(r, c)) throw new UserError("Only the teacher shares video.");
        if (t.kind === "audio" && !maySpeak(r, lessonRules)) throw new UserError("Raise your hand and wait for the teacher to let you speak.");
      }
      const named = o.tracks.map((t) => ({ ...t, trackName: `${t.kind}-${randomBytes(8).toString("hex")}` }));
      const reply = await publishTracks(r.rtcSessionId, o.offer, named.map(({ mid, trackName }) => ({ mid, trackName })));
      const ok = named.filter((t) => !reply.tracks?.find((x) => x.mid === t.mid && x.errorCode));
      const kinds = new Set(ok.map((t) => t.kind));
      await db.update(P).set({ tracks: [...r.tracks.filter((t) => !kinds.has(t.kind)), ...ok.map((t) => ({ name: t.trackName, kind: t.kind }))] }).where(me(c, ctx));
      return { answer: reply.sessionDescription, tracks: named.map((t) => ({ mid: t.mid, kind: t.kind, trackName: t.trackName, ok: ok.includes(t) })) };
    }
    case "pull": {
      needLive();
      const r = needRow();
      if (!r.rtcSessionId) throw new UserError("Connect first.");
      // Only tracks that people in this lesson are sending right now.
      const people = await db.select().from(P).where(and(eq(P.classId, c.id), inArray(P.rtcSessionId, [...new Set(o.tracks.map((t) => t.sessionId))])));
      const allowed = o.tracks.filter((t) => {
        const p = people.find((x) => x.rtcSessionId === t.sessionId);
        return p && isPresent(p) && !p.waiting && !p.removedAt && sameRoom(r, p, open) && p.tracks.some((x) => x.name === t.trackName);
      });
      if (!allowed.length) return { tracks: [], requiresImmediateRenegotiation: false };
      const reply = await pullTracks(r.rtcSessionId, allowed.map((t) => ({ sessionId: t.sessionId, trackName: t.trackName, preferredRid: t.rid })));
      return { offer: reply.requiresImmediateRenegotiation ? reply.sessionDescription : undefined, tracks: reply.tracks ?? [] };
    }
    case "renegotiate": {
      const r = needRow();
      if (!r.rtcSessionId) throw new UserError("Connect first.");
      await renegotiate(r.rtcSessionId, o.answer);
      return { ok: true };
    }
    case "close": {
      const r = needRow();
      if (!r.rtcSessionId) return { ok: true };
      const reply = await closeTracks(r.rtcSessionId, o.mids, o.offer);
      if (o.kinds.length) await db.update(P).set({ tracks: r.tracks.filter((t) => !o.kinds.includes(t.kind)) }).where(me(c, ctx));
      return { answer: reply.sessionDescription };
    }
    case "layer": {
      const r = needRow();
      if (r.rtcSessionId) await preferLayer(r.rtcSessionId, o.mids, o.rid);
      return { ok: true };
    }
  }
}

/** A person's sent tracks without their microphone, when the new rules no longer let them speak. */
function stripAudio(p: { role: string; canSpeak: boolean; room: number | null; tracks: { name: string; kind: "audio" | "video" | "screen" }[] }, rules: { audience: string; openMic: boolean; breakoutsOpen: boolean }) {
  return maySpeak(p, rules) ? {} : { tracks: p.tracks.filter((t) => t.kind !== "audio") };
}

async function addStroke(classId: string, data: typeof s.onlineClassStrokes.$inferInsert.data) {
  const [row] = await db.insert(s.onlineClassStrokes).values({ classId, data }).returning({ id: s.onlineClassStrokes.id });
  return row.id;
}

/** Everything the room needs to draw itself; chat and strokes only after the ids the page already has. */
async function state(ctx: Ctx, c0: OnlineClass, host: boolean, msgAfter: number, strokeAfter: number) {
  const c = (await db.query.onlineClasses.findFirst({ where: eq(s.onlineClasses.id, c0.id) }))!;
  const rows = await db.select({ p: P, name: s.users.name, kidFirst: s.students.firstName, kidLast: s.students.lastName, kidUser: s.students.userId })
    .from(P).innerJoin(s.users, eq(s.users.id, P.userId)).leftJoin(s.students, eq(s.students.id, P.studentId))
    .where(and(eq(P.classId, c.id), isNull(P.removedAt)));
  const now = Date.now();
  const mine = rows.find((r) => r.p.userId === ctx.user.id)?.p;
  const open = !!c.breakouts;
  const rules = { audience: c.audience, openMic: c.openMic, breakoutsOpen: open };
  const lesson = {
    status: c.status, chatOn: c.chatOn, openMic: c.openMic, startedAt: c.startedAt?.toISOString() ?? null, minutes: c.minutes,
    waitingRoom: c.waitingRoom, meeting: isMeeting(c), breakouts: c.breakouts?.names ?? null,
    // Everyone in the lesson is told while it is being recorded (C-EDU-125). Not even asked while recording is off.
    ...(recordingOffered() ? { recording: await beingRecorded(c.id) } : {}),
  };
  // In the waiting room: nothing about the room until a host lets them in.
  if (mine?.waiting && !mine.leftAt) {
    return {
      lesson, me: { userId: ctx.user.id, host, canSpeak: false, canVideo: false, handUp: false, joined: true, waiting: true, room: null },
      people: [], waiting: [], messages: [], hidden: [], strokes: [],
    };
  }
  const label = (r: (typeof rows)[number]) =>
    r.kidFirst && r.kidUser !== r.p.userId ? `${r.kidFirst} ${r.kidLast} (with ${r.name.split(" ")[0]})` : r.name;
  const viewer = { room: mine?.room ?? null };
  const people = rows.filter((r) => isPresent(r.p, now) && !r.p.waiting).map((r) => {
    // Microphones count only while allowed, so a muted student can't keep sending sound; cameras only for those who may send them.
    const speaking = maySpeak(r.p, rules);
    const video = mayVideo(r.p, c);
    // With breakout rooms open, people hear and see only those in the same room (the host still sees who is where).
    const near = sameRoom(viewer, r.p, open);
    return {
      userId: r.p.userId, name: label(r), role: r.p.role, handUp: r.p.handUpAt?.toISOString() ?? null, canSpeak: r.p.canSpeak,
      sessionId: near ? r.p.rtcSessionId : null,
      tracks: near ? r.p.tracks.filter((t) => (t.kind === "audio" ? speaking : t.kind === "video" ? video : r.p.role === "host")) : [],
      room: r.p.room,
      // Only the teacher sees how each student's connection is doing.
      health: host ? r.p.health : null,
    };
  }).filter((p) => host || !open || p.room === viewer.room || (p.room === null && viewer.room === null));
  const waiting = host ? rows.filter((r) => r.p.waiting && isPresent(r.p, now)).map((r) => ({ userId: r.p.userId, name: label(r) })) : [];
  const msgs = await db.select({ id: s.onlineClassMessages.id, userId: s.onlineClassMessages.userId, body: s.onlineClassMessages.body, at: s.onlineClassMessages.createdAt, hidden: s.onlineClassMessages.hiddenAt, name: s.users.name, room: s.onlineClassMessages.room })
    .from(s.onlineClassMessages).innerJoin(s.users, eq(s.users.id, s.onlineClassMessages.userId))
    .where(and(eq(s.onlineClassMessages.classId, c.id), gt(s.onlineClassMessages.id, msgAfter))).orderBy(asc(s.onlineClassMessages.id)).limit(200);
  let strokes = await db.select({ id: s.onlineClassStrokes.id, data: s.onlineClassStrokes.data }).from(s.onlineClassStrokes)
    .where(and(eq(s.onlineClassStrokes.classId, c.id), gt(s.onlineClassStrokes.id, strokeAfter))).orderBy(asc(s.onlineClassStrokes.id)).limit(3000);
  // A newcomer gets the whole log, since a Clear can be undone; a log with no undo since the last Clear
  // can safely start at that Clear.
  const lastClear = strokes.map((x) => x.data.kind).lastIndexOf("clear");
  if (strokeAfter === 0 && lastClear >= 0 && !strokes.slice(lastClear).some((x) => x.data.kind === "undo")) strokes = strokes.slice(lastClear);
  // Hidden messages are taken out for everyone, including those who already have them.
  const hidden = host ? [] : (await db.select({ id: s.onlineClassMessages.id }).from(s.onlineClassMessages)
    .where(and(eq(s.onlineClassMessages.classId, c.id), sql`${s.onlineClassMessages.hiddenAt} > now() - interval '2 minutes'`))).map((r) => r.id);
  const meSeat = mine ?? { role: host ? "host" : "student", canSpeak: false, room: null };
  return {
    lesson,
    me: { userId: ctx.user.id, host, canSpeak: maySpeak(meSeat, rules), canVideo: mayVideo(meSeat, c), handUp: !!mine?.handUpAt, joined: !!mine && !mine.leftAt, waiting: false, room: mine?.room ?? null },
    people,
    waiting,
    messages: msgs.filter((m) => (host || !m.hidden) && messageVisible(m.room, viewer.room, open)).map((m) => ({ id: m.id, userId: m.userId, name: people.find((p) => p.userId === m.userId)?.name ?? m.name, body: m.body, at: m.at.toISOString(), hidden: !!m.hidden })),
    hidden,
    strokes,
  };
}
