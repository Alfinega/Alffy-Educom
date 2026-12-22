import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampDate, timestampFromDate, type Timestamp } from "@bufbuild/protobuf/wkt";
import { and, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, or, type SQL } from "drizzle-orm";
import { AdmissionService, AssignmentService, EventService, LibraryService, NotificationService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { runActionFull, runAction } from "./bridge";
import { eventSchema } from "../validation";
import { addDays, eventVisible, fromKampala, occurrences, rsvpCounts } from "../events";
import { eventScope } from "../school-events";
import { addSchoolEvent, cancelSchoolEvent, rsvpSchoolEvent } from "../school-events-admin";
import { feed, markRead } from "../notifications";
import { todayUG } from "../queries";
import { teachScope } from "../learning";
import { campusLimit, inCampus } from "../campus-rules";
import { createApplication, updateApplicationStatus } from "@/app/(app)/admissions/actions";
import { markWork, setAssignment } from "@/app/(app)/assignments/actions";
import { addBook, issueBook, payFine, returnBook } from "@/app/(app)/library/actions";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const NONE = "00000000-0000-0000-0000-000000000000";
const base = () => (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
/** A timestamp as the Kampala wall-clock "YYYY-MM-DDTHH:MM" the screens' forms send. */
const kampalaLocal = (t: Timestamp) => new Date(timestampDate(t).getTime() + 3 * 3600_000).toISOString().slice(0, 16);

type Ev = typeof s.schoolEvents.$inferSelect;
const eventOut = (e: Ev, extra: { dates?: string[]; mine?: string; counts?: { yes: number; maybe: number; no: number } } = {}) => ({
  id: e.id, title: e.title, details: e.details, location: e.location, startsAt: ts(e.startsAt), endsAt: ts(e.endsAt), allDay: e.allDay,
  audience: e.audience, classId: opt(e.streamId), campusId: opt(e.campusId), repeat: e.repeat, repeatUntil: opt(e.repeatUntil), askRsvp: e.askRsvp,
  cancelled: !!e.cancelledAt, dates: extra.dates ?? [], myRsvp: extra.mine, rsvpCounts: extra.counts,
});

type App = typeof s.applications.$inferSelect;
const appOut = (a: App) => ({
  id: a.id, ref: a.ref, status: a.status, applicantName: a.applicantName, levelId: opt(a.levelId), interviewAt: ts(a.interviewAt),
  decisionNote: opt(a.decisionNote), studentId: opt(a.studentId), createdAt: ts(a.createdAt), updatedAt: ts(a.updatedAt),
  details: Object.fromEntries(Object.entries(a.data).flatMap(([sec, v]) => Object.entries(v).map(([k, x]) => [`${sec}.${k}`, x]))),
});
const APP_STATUSES = ["applied", "under_review", "docs_missing", "interview_set", "interview_done", "payment_pending", "rejected", "enrolled"] as const;

type Asg = typeof s.assignments.$inferSelect;
const asgOut = (a: Asg, n = 0) => ({
  id: a.id, classId: a.streamId, subjectId: a.subjectId, title: a.title, instructions: a.instructions, dueAt: ts(a.dueAt), maxScore: a.maxScore,
  allowLate: a.allowLate, hasRubric: !!a.rubric, createdAt: ts(a.createdAt), submissions: n,
});

/** Assignments within what the person teaches (null = every assignment in the school). */
async function teachWhere(ctx: Parameters<typeof teachScope>[0]): Promise<SQL | undefined> {
  const scope = await teachScope(ctx);
  if (!scope) return undefined;
  const parts: SQL[] = scope.pairs.map((p) => and(eq(s.assignments.streamId, p.streamId), eq(s.assignments.subjectId, p.subjectId))!);
  if (scope.departments.length) {
    const subj = await db.select({ id: s.subjects.id }).from(s.subjects).where(and(eq(s.subjects.schoolId, ctx.school.id), inArray(s.subjects.department, scope.departments)));
    if (subj.length) parts.push(inArray(s.assignments.subjectId, subj.map((x) => x.id)));
  }
  return parts.length ? or(...parts) : eq(s.assignments.id, NONE);
}

async function loansOut(rows: (typeof s.loans.$inferSelect)[]) {
  const bookIds = [...new Set(rows.map((r) => r.bookId))], stuIds = rows.flatMap((r) => (r.studentId ? [r.studentId] : [])), memIds = rows.flatMap((r) => (r.membershipId ? [r.membershipId] : []));
  const [books, stus, mems] = await Promise.all([
    bookIds.length ? db.select({ id: s.books.id, title: s.books.title }).from(s.books).where(inArray(s.books.id, bookIds)) : [],
    stuIds.length ? db.select({ id: s.students.id, f: s.students.firstName, l: s.students.lastName }).from(s.students).where(inArray(s.students.id, stuIds)) : [],
    memIds.length ? db.select({ id: s.memberships.id, n: s.users.name }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId)).where(inArray(s.memberships.id, memIds)) : [],
  ]);
  return rows.map((l) => ({
    id: l.id, bookId: l.bookId, bookTitle: books.find((b) => b.id === l.bookId)?.title ?? "", borrowerType: l.borrowerType, studentId: opt(l.studentId), staffId: opt(l.membershipId),
    borrowerName: l.studentId ? (stus.find((x) => x.id === l.studentId) ? `${stus.find((x) => x.id === l.studentId)!.f} ${stus.find((x) => x.id === l.studentId)!.l}` : "") : mems.find((x) => x.id === l.membershipId)?.n ?? "",
    issuedOn: l.issuedOn, dueOn: l.dueOn, returnedOn: opt(l.returnedOn), fine: BigInt(Math.round(Number(l.fine))), finePaid: l.finePaid,
  }));
}
async function loanById(schoolId: string, id: string) {
  const l = await db.query.loans.findFirst({ where: and(eq(s.loans.id, id), eq(s.loans.schoolId, schoolId)) });
  if (!l) throw notFound("No loan with that id.");
  return (await loansOut([l]))[0];
}
async function onShelf(bookIds: string[]) {
  if (!bookIds.length) return new Map<string, number>();
  const rows = await db.select({ b: s.loans.bookId, n: count() }).from(s.loans).where(and(inArray(s.loans.bookId, bookIds), isNull(s.loans.returnedOn))).groupBy(s.loans.bookId);
  return new Map(rows.map((r) => [r.b, r.n]));
}

/** Events, notifications, admissions, assignments and the library on the developer API (D-EDU-104). */
export function batch1Routes(r: ConnectRouter) {
  r.service(EventService, {
    async listEvents(req, hc) {
      const { ctx } = callOf(hc);
      const from = req.from || todayUG(), to = req.to || addDays(from, 60);
      if (!isDay(from) || !isDay(to)) throw invalid("from and to must be YYYY-MM-DD.");
      if (to < from || to > addDays(from, 366)) throw invalid("to must be on or after from, and at most 366 days later.");
      const scope = await eventScope(ctx);
      const rows = await db.select().from(s.schoolEvents).where(and(eq(s.schoolEvents.schoolId, ctx.school.id), lte(s.schoolEvents.startsAt, fromKampala(addDays(to, 1))),
        or(ne(s.schoolEvents.repeat, "none"), gte(s.schoolEvents.startsAt, fromKampala(from))))).limit(1000);
      const seen = rows.filter((e) => eventVisible(e, scope)).map((e) => ({ e, dates: occurrences(e, from, to) })).filter((x) => x.dates.length);
      const ids = seen.map((x) => x.e.id);
      const rsvps = ids.length ? await db.select().from(s.eventRsvps).where(inArray(s.eventRsvps.eventId, ids)) : [];
      const manage = ctx.perms.has("announce.send");
      return {
        events: seen.sort((a, b) => a.dates[0].localeCompare(b.dates[0])).map(({ e, dates }) => eventOut(e, {
          dates, mine: rsvps.find((x) => x.eventId === e.id && x.userId === ctx.user.id)?.response,
          counts: manage && e.askRsvp ? rsvpCounts(rsvps.filter((x) => x.eventId === e.id)) : undefined,
        })),
      };
    },
    async createEvent(req, hc) {
      const { ctx } = callOf(hc);
      const v = eventSchema.parse({
        title: req.title, details: req.details ?? "", location: req.location ?? "", day: req.day, startTime: req.startTime ?? "", endTime: req.endTime ?? "",
        audience: req.audience, streamId: req.classId ?? "", repeat: req.repeat || "none", repeatUntil: req.repeatUntil ?? "", askRsvp: req.askRsvp,
      });
      const ev = await addSchoolEvent(ctx, v, uuid(req.campusId, "campus_id") ?? null);
      return { event: eventOut(ev) };
    },
    async cancelEvent(req, hc) {
      const { ctx } = callOf(hc);
      return { event: eventOut(await cancelSchoolEvent(ctx, uuid(req.id, "id", true)!)) };
    },
    async rsvpEvent(req, hc) {
      const { ctx } = callOf(hc);
      if (!["yes", "maybe", "no"].includes(req.response)) throw invalid("response must be one of: yes, maybe, no.");
      await rsvpSchoolEvent(ctx, uuid(req.id, "id", true)!, req.response as "yes" | "maybe" | "no");
      return {};
    },
  });

  r.service(NotificationService, {
    async listNotifications(req, hc) {
      const { ctx } = callOf(hc);
      const limit = Math.min(100, Math.max(1, req.limit ?? 30));
      const where = and(eq(s.notifications.userId, ctx.user.id), req.unreadOnly ? isNull(s.notifications.readAt) : undefined);
      const [rows, f] = await Promise.all([db.select().from(s.notifications).where(where).orderBy(desc(s.notifications.createdAt)).limit(limit), feed(ctx.user.id, 1)]);
      return {
        notifications: rows.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, url: n.href ? (n.href.startsWith("/") ? `${base()}${n.href}` : n.href) : undefined, read: !!n.readAt, createdAt: ts(n.createdAt) })),
        unread: f.unread,
      };
    },
    async markNotificationsRead(req, hc) {
      const { ctx } = callOf(hc);
      if (!req.all && !req.ids.length) throw invalid("Give ids, or set all.");
      if (req.ids.length > 100) throw invalid("At most 100 ids.");
      await markRead(ctx.user.id, req.all ? "all" : req.ids.map((x, i) => uuid(x, `ids[${i}]`, true)!));
      return { unread: (await feed(ctx.user.id, 1)).unread };
    },
  });

  r.service(AdmissionService, {
    async listApplications(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      if (!ctx.perms.has("admissions.manage")) throw invalid("Admissions aren't open to this key's owner.");
      const where: SQL[] = [eq(s.applications.schoolId, ctx.school.id)];
      if (req.status) {
        if (!(APP_STATUSES as readonly string[]).includes(req.status)) throw invalid(`status must be one of: ${APP_STATUSES.join(", ")}.`);
        where.push(eq(s.applications.status, req.status as (typeof APP_STATUSES)[number]));
      }
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.applications).where(and(...where)).orderBy(desc(s.applications.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.applications).where(and(...where)),
      ]);
      return { applications: rows.map(appOut), page: pageInfo(p, rows.length, n) };
    },
    async createApplication(req, hc) {
      const { ctx } = callOf(hc);
      const res = await runActionFull(createApplication, {
        "student.firstName": req.firstName, "student.lastName": req.lastName, "student.gender": req.gender, "student.dateOfBirth": req.dateOfBirth,
        "student.nationality": req.nationality, "academic.levelId": req.levelId, "academic.previousSchool": req.previousSchool ?? "", "academic.lastResults": req.lastResults ?? "",
        "guardian.name": req.guardianName, "guardian.relationship": req.guardianRelationship, "guardian.phone": req.guardianPhone, "guardian.email": req.guardianEmail ?? "",
        "documents.birthCertificate": req.hasBirthCertificate, "documents.reportCard": req.hasReportCard, "documents.photo": req.hasPhoto, "notes.notes": req.notes ?? "",
      });
      const id = /created=([0-9a-f-]{36})/.exec(res.redirect ?? "")?.[1];
      const a = id ? await db.query.applications.findFirst({ where: and(eq(s.applications.id, id), eq(s.applications.schoolId, ctx.school.id)) }) : undefined;
      if (!a) throw notFound("The application was saved but couldn't be read back.");
      return { application: appOut(a) };
    },
    async updateApplicationStatus(req, hc) {
      const { ctx } = callOf(hc);
      const id = uuid(req.id, "id", true)!;
      await runAction(updateApplicationStatus, { id, status: req.status, interviewAt: req.interviewAt, decisionNote: req.decisionNote });
      const a = await db.query.applications.findFirst({ where: and(eq(s.applications.id, id), eq(s.applications.schoolId, ctx.school.id)) });
      return { application: appOut(a!) };
    },
  });

  r.service(AssignmentService, {
    async listAssignments(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      if (!ctx.perms.has("learning.teach")) throw invalid("Assignments here are for teachers; students see theirs in the app.");
      const where: SQL[] = [eq(s.assignments.schoolId, ctx.school.id)];
      const mine = await teachWhere(ctx);
      if (mine) where.push(mine);
      const classId = uuid(req.classId, "class_id");
      if (classId) where.push(eq(s.assignments.streamId, classId));
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.assignments).where(and(...where)).orderBy(desc(s.assignments.dueAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.assignments).where(and(...where)),
      ]);
      const counts = rows.length ? await db.select({ a: s.submissions.assignmentId, n: count() }).from(s.submissions).where(inArray(s.submissions.assignmentId, rows.map((x) => x.id))).groupBy(s.submissions.assignmentId) : [];
      return { assignments: rows.map((a) => asgOut(a, counts.find((c) => c.a === a.id)?.n ?? 0)), page: pageInfo(p, rows.length, n) };
    },
    async createAssignment(req, hc) {
      const { ctx } = callOf(hc);
      const classId = uuid(req.classId, "class_id", true)!, subjectId = uuid(req.subjectId, "subject_id", true)!;
      if (!req.dueAt) throw invalid("due_at is required.");
      const started = new Date();
      await runAction(setAssignment, { pair: `${classId}|${subjectId}`, title: req.title, instructions: req.instructions, dueAt: kampalaLocal(req.dueAt), maxScore: req.maxScore, allowLate: req.allowLate });
      const [a] = await db.select().from(s.assignments).where(and(eq(s.assignments.schoolId, ctx.school.id), eq(s.assignments.createdBy, ctx.user.id), eq(s.assignments.streamId, classId), eq(s.assignments.subjectId, subjectId), gte(s.assignments.createdAt, new Date(started.getTime() - 1000))))
        .orderBy(desc(s.assignments.createdAt)).limit(1);
      if (!a) throw notFound("The assignment was saved but couldn't be read back.");
      return { assignment: asgOut(a) };
    },
    async listSubmissions(req, hc) {
      const { ctx } = callOf(hc);
      const a = await db.query.assignments.findFirst({ where: and(eq(s.assignments.id, uuid(req.assignmentId, "assignment_id", true)!), eq(s.assignments.schoolId, ctx.school.id)) });
      const mine = await teachWhere(ctx);
      if (!a || (mine && !(await db.select({ id: s.assignments.id }).from(s.assignments).where(and(eq(s.assignments.id, a.id), mine))).length)) throw notFound("No assignment with that id that this key can see.");
      const rows = await db.select({ x: s.submissions, f: s.students.firstName, l: s.students.lastName }).from(s.submissions).innerJoin(s.students, eq(s.students.id, s.submissions.studentId))
        .where(eq(s.submissions.assignmentId, a.id)).orderBy(s.students.lastName);
      return {
        assignment: asgOut(a, rows.length),
        submissions: rows.map(({ x, f, l }) => ({
          id: x.id, studentId: x.studentId, studentName: `${f} ${l}`, body: x.body, submittedAt: ts(x.submittedAt), late: x.late, score: opt(x.score), feedback: opt(x.feedback),
          markedAt: ts(x.markedAt), similarity: x.similarity?.matches.length ? Math.round(Math.max(...x.similarity.matches.map((m) => m.score)) * 100) : undefined,
        })),
      };
    },
    async markSubmission(req, hc) {
      const { ctx } = callOf(hc);
      const id = uuid(req.submissionId, "submission_id", true)!;
      const sub = await db.query.submissions.findFirst({ where: eq(s.submissions.id, id) });
      const a = sub && await db.query.assignments.findFirst({ where: and(eq(s.assignments.id, sub.assignmentId), eq(s.assignments.schoolId, ctx.school.id)) });
      if (!sub || !a) throw notFound("No submission with that id.");
      if (a.rubric) throw invalid("This assignment is marked with a rubric. Mark it in EDUCOM.");
      await runAction(markWork, { submissionId: id, score: req.score, feedback: req.feedback });
      const [row] = await db.select({ x: s.submissions, f: s.students.firstName, l: s.students.lastName }).from(s.submissions).innerJoin(s.students, eq(s.students.id, s.submissions.studentId)).where(eq(s.submissions.id, id));
      return { submission: { id, studentId: row.x.studentId, studentName: `${row.f} ${row.l}`, body: row.x.body, submittedAt: ts(row.x.submittedAt), late: row.x.late, score: opt(row.x.score), feedback: opt(row.x.feedback), markedAt: ts(row.x.markedAt) } };
    },
  });

  r.service(LibraryService, {
    async listBooks(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      if (!ctx.perms.has("library.manage")) throw invalid("The library isn't open to this key's owner.");
      const where: SQL[] = [eq(s.books.schoolId, ctx.school.id)];
      const q = req.query?.trim().slice(0, 60);
      if (q) where.push(or(ilike(s.books.title, `%${q}%`), ilike(s.books.author, `%${q}%`), ilike(s.books.isbn, `%${q}%`))!);
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.books).where(and(...where)).orderBy(s.books.title).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.books).where(and(...where)),
      ]);
      const out = await onShelf(rows.map((b) => b.id));
      return { books: rows.map((b) => ({ id: b.id, title: b.title, author: b.author, isbn: opt(b.isbn), category: opt(b.category), copies: b.copies, onShelf: b.copies - (out.get(b.id) ?? 0), campusId: opt(b.campusId) })), page: pageInfo(p, rows.length, n) };
    },
    async addBook(req, hc) {
      const { ctx } = callOf(hc);
      // Books have no creation time, so the new row is the one that wasn't there before.
      const same = and(eq(s.books.schoolId, ctx.school.id), eq(s.books.title, req.title.trim()), eq(s.books.author, req.author.trim()));
      const before = new Set((await db.select({ id: s.books.id }).from(s.books).where(same)).map((x) => x.id));
      await runAction(addBook, { title: req.title, author: req.author, isbn: req.isbn, category: req.category, copies: req.copies, campusId: req.campusId });
      const b = (await db.select().from(s.books).where(same)).find((x) => !before.has(x.id));
      if (!b) throw notFound("The book was saved but couldn't be read back.");
      return { book: { id: b.id, title: b.title, author: b.author, isbn: opt(b.isbn), category: opt(b.category), copies: b.copies, onShelf: b.copies, campusId: opt(b.campusId) } };
    },
    async listLoans(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      if (!ctx.perms.has("library.manage")) throw invalid("The library isn't open to this key's owner.");
      const status = req.status || "out";
      const today = todayUG();
      const where: SQL[] = [eq(s.loans.schoolId, ctx.school.id)];
      if (status === "out") where.push(isNull(s.loans.returnedOn));
      else if (status === "overdue") where.push(isNull(s.loans.returnedOn), lt(s.loans.dueOn, today));
      else if (status === "returned") where.push(isNotNull(s.loans.returnedOn));
      else if (status !== "all") throw invalid("status must be one of: out, overdue, returned, all.");
      const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
      const [rows, [{ n }]] = await Promise.all([
        db.select({ l: s.loans, bc: s.books.campusId }).from(s.loans).innerJoin(s.books, eq(s.books.id, s.loans.bookId)).where(and(...where)).orderBy(desc(s.loans.issuedOn)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.loans).where(and(...where)),
      ]);
      return { loans: await loansOut(rows.filter((x) => inCampus(x.bc, limit)).map((x) => x.l)), page: pageInfo(p, rows.length, n) };
    },
    async issueBook(req, hc) {
      const { ctx } = callOf(hc);
      const bookId = uuid(req.bookId, "book_id", true)!, stu = uuid(req.studentId, "student_id"), staff = uuid(req.staffId, "staff_id");
      if (!!stu === !!staff) throw invalid("Give either student_id or staff_id.");
      const mine = and(eq(s.loans.schoolId, ctx.school.id), eq(s.loans.bookId, bookId), isNull(s.loans.returnedOn), stu ? eq(s.loans.studentId, stu) : eq(s.loans.membershipId, staff!));
      const before = new Set((await db.select({ id: s.loans.id }).from(s.loans).where(mine)).map((x) => x.id));
      const note = await runAction(issueBook, { bookId, borrower: stu ? `student:${stu}` : `staff:${staff}`, days: req.days });
      const l = (await db.select().from(s.loans).where(mine)).find((x) => !before.has(x.id));
      if (!l) throw notFound("The loan was saved but couldn't be read back.");
      return { loan: (await loansOut([l]))[0], note };
    },
    async returnBook(req, hc) {
      const { ctx } = callOf(hc);
      const id = uuid(req.loanId, "loan_id", true)!;
      const note = await runAction(returnBook, { id });
      return { loan: await loanById(ctx.school.id, id), note };
    },
    async markFinePaid(req, hc) {
      const { ctx } = callOf(hc);
      const id = uuid(req.loanId, "loan_id", true)!;
      await runAction(payFine, { id });
      return { loan: await loanById(ctx.school.id, id) };
    },
  });
}
