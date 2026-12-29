import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampDate, timestampFromDate, type Timestamp } from "@bufbuild/protobuf/wkt";
import { and, count, desc, eq, inArray, or, type SQL } from "drizzle-orm";
import { OnlineClassService, TodoService, type CloseQrRegisterRequest, type GetQrRegisterRequest, type OpenQrRegisterRequest } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { closeSession, openSession, sessionFrame } from "../qr-attendance";
import { addTodo, deleteTodo, myTodos, setTodoDone, updateTodo } from "../todos";
import { cancelOnlineClass, classAttendance, scheduleOnlineClass } from "../online-class-admin";
import { findClass, forStreams, isSchoolLeader } from "../online-classes";
import { deleteRecording, recordingsOf } from "../lesson-recordings";
import { teachScope } from "../learning";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const base = () => (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");
const day = (v: string | undefined, name: string) => {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw invalid(`${name} must be YYYY-MM-DD.`);
  return v;
};

type Frame = Awaited<ReturnType<typeof sessionFrame>>;
const registerOut = (id: string, f: Frame) => ({
  id, classId: f.streamId, className: f.className, open: f.open, closesAt: ts(new Date(f.closesAt)), lateAfter: ts(new Date(f.lateAfter)),
  checkInUrl: opt(f.url), nextChangeMs: f.nextChangeMs, locationCheck: f.locationCheck, radiusM: opt(f.radiusM), total: f.total,
  checkIns: f.checkins.map((c) => ({ name: c.name, status: c.status, distanceM: opt(c.distanceM), at: ts(new Date(c.at)) })),
});

type Cls = typeof s.onlineClasses.$inferSelect;
async function classesOut(rows: Cls[]) {
  const ids = rows.map((r) => r.id);
  const [links, hosts] = await Promise.all([
    ids.length ? db.select().from(s.onlineClassStreams).where(inArray(s.onlineClassStreams.classId, ids)) : Promise.resolve([]),
    rows.length ? db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, [...new Set(rows.map((r) => r.hostId))])) : Promise.resolve([]),
  ]);
  return rows.map((c) => ({
    id: c.id, title: c.title, agenda: c.agenda, audience: c.audience, classIds: links.filter((l) => l.classId === c.id).map((l) => l.streamId),
    subjectId: opt(c.subjectId), hostName: hosts.find((h) => h.id === c.hostId)?.name ?? "", startsAt: ts(c.startsAt), minutes: c.minutes,
    status: c.status, waitingRoom: c.waitingRoom, url: `${base()}/online-classes/${c.id}`,
  }));
}

type TodoRow = typeof s.todos.$inferSelect;
const todoOut = (t: TodoRow) => ({
  id: t.id, title: t.title, notes: t.notes, dueOn: opt(t.dueOn), lessonId: opt(t.slotId), eventId: opt(t.eventId),
  done: !!t.doneAt, doneAt: ts(t.doneAt), createdAt: ts(t.createdAt),
});
async function todoById(userId: string, schoolId: string, id: string) {
  const t = await db.query.todos.findFirst({ where: and(eq(s.todos.id, id), eq(s.todos.userId, userId), eq(s.todos.schoolId, schoolId)) });
  if (!t) throw notFound("No to-do with that id for this key's owner.");
  return t;
}

const STATUSES = ["scheduled", "live", "ended", "cancelled"] as const;

type HC = Parameters<typeof callOf>[0];

/** QR registers on AttendanceService (C-EDU-059). */
export async function openQrRegister(req: OpenQrRegisterRequest, hc: HC) {
  const { ctx } = callOf(hc);
  const check = req.radiusM !== undefined || req.latitude !== undefined || req.longitude !== undefined;
  if (check && (req.latitude === undefined || req.longitude === undefined)) throw invalid("latitude and longitude are both needed for the location check.");
  const id = await openSession(ctx, {
    streamId: uuid(req.classId, "class_id", true)!, minutes: req.minutes ?? 15, lateAfter: req.lateAfterMinutes ?? 10,
    radiusM: check ? req.radiusM ?? 150 : null, lat: check ? req.latitude ?? null : null, lng: check ? req.longitude ?? null : null,
  });
  return { register: registerOut(id, await sessionFrame(ctx, id)) };
}
export async function getQrRegister(req: GetQrRegisterRequest, hc: HC) {
  const { ctx } = callOf(hc);
  const id = uuid(req.id, "id", true)!;
  return { register: registerOut(id, await sessionFrame(ctx, id)) };
}
export async function closeQrRegister(req: CloseQrRegisterRequest, hc: HC) {
  const { ctx } = callOf(hc);
  const id = uuid(req.id, "id", true)!;
  const note = await closeSession(ctx, id, req.markRestAbsent);
  return { register: registerOut(id, await sessionFrame(ctx, id)), note };
}

/** Online classes and to-dos (C-EDU-059, C-EDU-060) on the developer API (D-EDU-104). */
export function lifeRoutes(r: ConnectRouter) {
  r.service(OnlineClassService, {
    async listOnlineClasses(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      const where: SQL[] = [eq(s.onlineClasses.schoolId, ctx.school.id)];
      const status = req.status;
      if (status) {
        if (!(STATUSES as readonly string[]).includes(status)) throw invalid(`status must be one of: ${STATUSES.join(", ")}.`);
        where.push(eq(s.onlineClasses.status, status as (typeof STATUSES)[number]));
      }
      // The same lessons the person sees on the Online classes screen: theirs, their classes', whole-school ones and staff meetings.
      const scope = await teachScope(ctx);
      if (scope && !isSchoolLeader(ctx)) where.push(or(eq(s.onlineClasses.hostId, ctx.user.id), forStreams([...new Set(scope.pairs.map((x) => x.streamId))]), eq(s.onlineClasses.audience, "staff"))!);
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.onlineClasses).where(and(...where)).orderBy(desc(s.onlineClasses.startsAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.onlineClasses).where(and(...where)),
      ]);
      return { onlineClasses: await classesOut(rows), page: pageInfo(p, rows.length, n) };
    },
    async scheduleOnlineClass(req, hc) {
      const { ctx } = callOf(hc);
      if (!["streams", "school", "staff"].includes(req.audience)) throw invalid("audience must be one of: streams, school, staff.");
      const classIds = req.classIds.map((x, i) => uuid(x, `class_ids[${i}]`, true)!);
      const { c, told } = await scheduleOnlineClass(ctx, {
        subjectId: uuid(req.subjectId, "subject_id") ?? null, audience: req.audience as "streams" | "school" | "staff", streamIds: classIds, levelIds: [],
        title: req.title, agenda: req.agenda ?? "", startsAt: req.startsAt ? timestampDate(req.startsAt as Timestamp) : null, minutes: req.minutes ?? 40, waitingRoom: req.waitingRoom,
      });
      return { onlineClass: (await classesOut([c]))[0], studentsTold: told };
    },
    async cancelOnlineClass(req, hc) {
      const { ctx } = callOf(hc);
      const c = await cancelOnlineClass(ctx, uuid(req.id, "id", true)!);
      return { onlineClass: (await classesOut([{ ...c, status: "cancelled" }]))[0] };
    },
    async listOnlineClassAttendance(req, hc) {
      const { ctx } = callOf(hc);
      const a = await classAttendance(ctx, uuid(req.id, "id", true)!);
      return {
        onlineClass: (await classesOut([a.c]))[0], heldMinutes: a.heldMinutes,
        visits: a.people.filter((v) => !v.waiting).map((v) => ({ userId: v.userId, name: v.name, role: v.role, studentId: opt(v.studentId), secondsIn: v.secondsIn, attended: v.attended })),
      };
    },
    async listOnlineClassRecordings(req, hc) {
      const { ctx } = callOf(hc);
      const c = await findClass(ctx, uuid(req.onlineClassId, "online_class_id", true)!);
      if (!c) throw notFound("No online class with that id in this school.");
      return { recordings: (await recordingsOf(ctx, c)).map((x) => ({
        id: x.id, onlineClassId: x.classId, recordedBy: x.by, startedAt: ts(x.startedAt), seconds: x.seconds, bytes: BigInt(x.bytes), keepUntil: ts(x.keepUntil),
        status: x.status, url: `${base()}/online-classes/${x.classId}`,
      })) };
    },
    async deleteOnlineClassRecording(req, hc) {
      await deleteRecording(callOf(hc).ctx, uuid(req.id, "id", true)!);
      return {};
    },
  });

  r.service(TodoService, {
    async listTodos(req, hc) {
      const { ctx } = callOf(hc);
      const all = await myTodos(ctx);
      const open = all.filter((t) => !t.doneAt);
      const done = req.includeDone ? all.filter((t) => t.doneAt).sort((a, b) => b.doneAt!.getTime() - a.doneAt!.getTime()).slice(0, 50) : [];
      return { todos: [...open, ...done].map(todoOut) };
    },
    async createTodo(req, hc) {
      const { ctx } = callOf(hc);
      await addTodo(ctx, { title: req.title, notes: req.notes ?? "", dueOn: day(req.dueOn, "due_on"), slotId: uuid(req.lessonId, "lesson_id") ?? null, eventId: uuid(req.eventId, "event_id") ?? null });
      const [t] = await db.select().from(s.todos).where(and(eq(s.todos.userId, ctx.user.id), eq(s.todos.schoolId, ctx.school.id))).orderBy(desc(s.todos.createdAt)).limit(1);
      return { todo: todoOut(t) };
    },
    async updateTodo(req, hc) {
      const { ctx } = callOf(hc);
      const id = uuid(req.id, "id", true)!;
      await todoById(ctx.user.id, ctx.school.id, id);
      await updateTodo(ctx, id, { title: req.title, notes: req.notes ?? "", dueOn: day(req.dueOn, "due_on"), slotId: uuid(req.lessonId, "lesson_id") ?? null, eventId: uuid(req.eventId, "event_id") ?? null });
      return { todo: todoOut(await todoById(ctx.user.id, ctx.school.id, id)) };
    },
    async completeTodo(req, hc) {
      const { ctx } = callOf(hc);
      const id = uuid(req.id, "id", true)!;
      await todoById(ctx.user.id, ctx.school.id, id);
      await setTodoDone(ctx, id, req.done);
      return { todo: todoOut(await todoById(ctx.user.id, ctx.school.id, id)) };
    },
    async deleteTodo(req, hc) {
      const { ctx } = callOf(hc);
      const id = uuid(req.id, "id", true)!;
      await todoById(ctx.user.id, ctx.school.id, id);
      await deleteTodo(ctx, id);
      return {};
    },
  });
}

