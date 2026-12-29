import "server-only";
import { and, desc, eq, gte, inArray, lte, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { auth } from "./better-auth";
import { buildCtx, Forbidden, type Ctx } from "./auth";
import { activeYear, currentTerm, roster, streamLabel, streamsOf, todayUG, visibleStreamIds } from "./queries";
import { attendancePct, tally, type Mark } from "./attendance";
import { defaultTimetable, periodTime, schoolDay } from "./timetable";
import { paidByInvoice } from "./fees";
import { navFor } from "./nav";
import { ROLE_LABEL } from "./rbac";
import { UserError } from "./errors";
import { upcomingFor } from "./online-classes";
import { hasSessionToken } from "./app-session";
export { hasSessionToken, hasTwoFactorCookie, openHandoff, safePath, sealHandoff, sessionCookies } from "./app-session";
import { APP_SESSION_HEADER, type AppChild, type AppSnapshot } from "@educom/brain/app";

/*
 * The EDUCOM apps (Android and desktop) talk to /api/app/*. They can't rely on browser cookies (the desktop
 * app runs from its own origin), so sign-in hands the app its Better Auth session cookies as a string, which
 * it keeps in secure storage and sends back as the X-Educom-Session header. The server rebuilds the same EDUCOM
 * context a browser gets from them, so roles, strikes, kill switches and read-only rules all still apply.
 */

export const SESSION_HEADER = APP_SESSION_HEADER;

/** Origins the desktop app runs from (Tauri serves its bundled files from these). */
const APP_ORIGINS = new Set(["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost", "http://localhost:8081"]);

export function cors(req: Request, res: Response) {
  const origin = req.headers.get("origin");
  if (origin && APP_ORIGINS.has(origin)) {
    res.headers.set("access-control-allow-origin", origin);
    res.headers.set("vary", "origin");
    res.headers.set("access-control-allow-headers", `content-type, ${SESSION_HEADER}`);
    res.headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
    res.headers.set("access-control-max-age", "600");
  }
  res.headers.set("cache-control", "no-store");
  return res;
}

/** Refuses browser requests from other websites. Apps send no Origin header (Android) or a Tauri origin (desktop). */
export function originAllowed(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  if (APP_ORIGINS.has(origin)) return true;
  const self = new URL(req.url).origin;
  return origin === self || origin === "https://educom.alfinega.com";
}

/** The EDUCOM context for an app request, or null when the session is missing or over. */
export async function appCtx(req: Request): Promise<Ctx | null> {
  const cookie = req.headers.get(SESSION_HEADER);
  if (!cookie || !hasSessionToken(cookie)) return null;
  const found = await auth.api.getSession({ headers: new Headers({ cookie }) }).catch(() => null);
  if (!found) return null;
  const session = await db.query.sessions.findFirst({ where: eq(s.sessions.id, found.session.id) });
  // Support sign-in (impersonation) sessions are website-only.
  if (!session || session.impersonationId) return null;
  const ctx = await buildCtx(session.userId, session.activeSchoolId, session.id);
  if (ctx && (!session.lastSeenAt || Date.now() - session.lastSeenAt.getTime() > 5 * 60_000)) {
    await db.update(s.sessions).set({ lastSeenAt: new Date() }).where(eq(s.sessions.id, session.id));
  }
  return ctx;
}

/* ---------- The offline snapshot: everything the app keeps on the device ---------- */

/** Modules the app shows natively (and offline). Everything else opens the website page inside the app. */
const NATIVE: Record<string, string> = {
  "/dashboard": "home", "/portal": "home", "/attendance": "attendance", "/timetable": "timetable", "/announcements": "announcements",
};

export async function snapshot(ctx: Ctx): Promise<AppSnapshot> {
  const schoolId = ctx.school.id;
  const [year, term, streams] = await Promise.all([activeYear(schoolId), currentTerm(schoolId), streamsOf(schoolId)]);
  const today = todayUG();
  const cfg = ctx.school.settings.timetable ?? defaultTimetable;
  const subjects = new Map((await db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, schoolId))).map((x) => [x.id, x.name]));
  const isFamily = ctx.perms.has("portal");
  const isStudent = ctx.roles.has("student") && !ctx.roles.has("parent");

  const modules = navFor(ctx.perms, ctx.user.systemRole, [...ctx.planOff, "links"]).map((g) => ({
    label: g.label,
    items: g.items.map((i) => ({ ...i, native: (NATIVE[i.href] ?? null) as AppSnapshot["modules"][number]["items"][number]["native"] })),
  }));

  // Announcements this person may read.
  const audiences = ["all", ...(ctx.perms.has("announce.send") || ctx.roles.has("staff") || ctx.roles.has("hod") ? ["staff"] : []), ...(isFamily ? [isStudent ? "students" : "parents"] : [])];
  const canSeeAll = ctx.perms.has("announce.send");
  const news = ctx.perms.has("announce.view") || ctx.perms.has("announce.send")
    ? await db.select().from(s.announcements)
      .where(and(eq(s.announcements.schoolId, schoolId), canSeeAll ? undefined : inArray(s.announcements.audience, audiences)))
      .orderBy(desc(s.announcements.createdAt)).limit(50)
    : [];

  // Registers the person can take, with each class list, so attendance works with no connection.
  let registers: { streamId: string; label: string; students: { id: string; name: string; studentNo: string }[]; today: Record<string, string> }[] = [];
  if (ctx.perms.has("attendance.mark") && year) {
    const visible = await visibleStreamIds(ctx);
    const mine = visible ? streams.filter((x) => visible.includes(x.id)) : streams;
    registers = await Promise.all(mine.map(async (st) => {
      const kids = await roster(st.id, year.id);
      const ids = kids.map((k) => k.id).concat("00000000-0000-0000-0000-000000000000");
      const marked = await db.select({ studentId: s.attendance.studentId, status: s.attendance.status }).from(s.attendance).where(and(eq(s.attendance.date, today), inArray(s.attendance.studentId, ids)));
      return { streamId: st.id, label: streamLabel(st), students: kids.map((k) => ({ id: k.id, name: `${k.lastName}, ${k.firstName}`, studentNo: k.studentNo })), today: Object.fromEntries(marked.map((m) => [m.studentId, m.status])) };
    }));
  }

  // Timetable: a teacher's own week; a family's children's week.
  const lessonsOut = (rows: (typeof s.timetableSlots.$inferSelect)[]) => rows
    .sort((a, b) => a.day - b.day || a.period - b.period)
    .map((l) => ({ day: l.day, period: l.period, time: periodTime(l.period, cfg), subject: subjects.get(l.subjectId) ?? "Lesson", room: l.room, stream: streamLabel(streams.find((x) => x.id === l.streamId) ?? { level: "", name: "" }).trim() }));
  let timetable: ReturnType<typeof lessonsOut> = [];
  if (term && ctx.memberships.some((m) => m.role === "staff" || m.role === "hod")) {
    const mids = ctx.memberships.map((m) => m.id);
    timetable = lessonsOut(await db.select().from(s.timetableSlots).where(and(eq(s.timetableSlots.termId, term.id), inArray(s.timetableSlots.teacherId, mids))));
  }

  // Family view (spec 12.1/12.2): each child's attendance, fees, lessons, results and what's due.
  let children: AppChild[] = [];
  if (isFamily) {
    const kids = await db.selectDistinct({ st: s.students }).from(s.students)
      .leftJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
      .leftJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
      .where(and(eq(s.students.schoolId, schoolId), or(eq(s.guardians.userId, ctx.user.id), eq(s.students.userId, ctx.user.id))));
    children = await Promise.all(kids.map(async ({ st }) => {
      const enrol = year ? await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, year.id)) }) : undefined;
      const stream = streams.find((x) => x.id === enrol?.streamId);
      const inv = term ? await db.query.invoices.findFirst({ where: and(eq(s.invoices.studentId, st.id), eq(s.invoices.termId, term.id)) }) : undefined;
      const paid = inv ? (await paidByInvoice([inv.id])).get(inv.id) ?? 0 : 0;
      const marks = term ? await db.select().from(s.attendance).where(and(eq(s.attendance.studentId, st.id), gte(s.attendance.date, term.startsOn), lte(s.attendance.date, term.endsOn))).orderBy(desc(s.attendance.date)) : [];
      const lessons = term && enrol ? await db.select().from(s.timetableSlots).where(and(eq(s.timetableSlots.termId, term.id), eq(s.timetableSlots.streamId, enrol.streamId))) : [];
      const grades = term ? await db.select({ subject: s.subjects.name, total: s.assessments.total, grade: s.assessments.grade }).from(s.assessments)
        .innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
        .where(and(eq(s.assessments.studentId, st.id), eq(s.assessments.termId, term.id), eq(s.assessments.status, "published"))).orderBy(desc(s.assessments.updatedAt)).limit(8) : [];
      const now = new Date();
      const due = enrol ? await db.select({ id: s.assignments.id, title: s.assignments.title, dueAt: s.assignments.dueAt }).from(s.assignments)
        .where(and(eq(s.assignments.streamId, enrol.streamId), gte(s.assignments.dueAt, now))).orderBy(s.assignments.dueAt).limit(5) : [];
      return {
        id: st.id, name: `${st.firstName} ${st.lastName}`, studentNo: st.studentNo, stream: stream ? streamLabel(stream) : null,
        attendancePct: attendancePct(marks.map((m) => m.status as Mark)),
        lastMark: marks[0] ? { date: marks[0].date, status: marks[0].status } : null,
        absentDays: marks.filter((m) => m.status === "absent").map((m) => m.date).slice(0, 10),
        fees: inv ? { number: inv.number, status: inv.status, balance: inv.amount - inv.discount - paid, amount: inv.amount } : null,
        lessons: lessonsOut(lessons),
        results: grades,
        due: due.map((d) => ({ id: d.id, title: d.title, dueAt: d.dueAt.toISOString() })),
        reportPath: term ? `/reports/${st.id}?term=${term.id}` : null,
      };
    }));
  }

  // Staff and admin summary.
  const summary: { label: string; value: string }[] = [];
  if (ctx.perms.has("students.view")) {
    const day = await db.select({ status: s.attendance.status }).from(s.attendance).where(and(eq(s.attendance.schoolId, schoolId), eq(s.attendance.date, today)));
    const t = tally(day.map((d) => d.status as Mark));
    summary.push({ label: "Present today", value: String(t.present + t.late) }, { label: "Absent today", value: String(t.absent) });
  }
  if (registers.length) summary.push({ label: "Registers to take", value: String(registers.filter((r) => r.students.length && Object.keys(r.today).length < r.students.length).length) });
  if (timetable.length && schoolDay(today)) summary.push({ label: "Lessons today", value: String(timetable.filter((l) => l.day === schoolDay(today)).length) });

  return {
    at: new Date().toISOString(),
    today,
    weekday: schoolDay(today),
    user: { id: ctx.user.id, name: ctx.user.name, email: ctx.user.email },
    school: { id: schoolId, name: ctx.school.name },
    schools: ctx.allSchools,
    roles: [...ctx.roles].map((r) => ROLE_LABEL[r]).concat(ctx.user.systemRole ? [ctx.user.systemRole.replace("system_", "System ").replace(/^\w/, (c) => c.toUpperCase())] : []),
    term: term ? { name: term.name, year: term.year } : null,
    readOnly: ctx.readOnly,
    warnings: ctx.warnings,
    switchedOff: ctx.switchedOff.map((x) => x.feature),
    mustFinishOnWeb: ctx.mustChangePassword ? "Please change your temporary password before you carry on." : null,
    twoStep: { on: ctx.user.mfaOn, mustSetUp: ctx.needsMfaSetup },
    can: {
      markAttendance: ctx.perms.has("attendance.mark") && !ctx.readOnly,
      sendAnnouncements: ctx.perms.has("announce.send") && !ctx.readOnly,
    },
    modules,
    summary,
    announcements: news.map((n) => ({ id: n.id, title: n.title, body: n.body, audience: n.audience, createdAt: n.createdAt.toISOString() })),
    registers,
    timetable,
    children,
    onlineClasses: await upcomingFor(ctx).catch(() => []),
  };
}

/* ---------- Offline changes the app sends when it's back online ---------- */

export type { AppOp as Op, AppOpResult as OpResult } from "@educom/brain/app";

export function errorMessage(e: unknown) {
  if (e instanceof Forbidden || e instanceof UserError) return e.message;
  if (e && typeof e === "object" && "issues" in e) return "Some details weren't valid.";
  console.error(e);
  return "Something went wrong on the server. It has been logged.";
}
