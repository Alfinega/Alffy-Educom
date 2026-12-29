import "server-only";
import { Code, ConnectError, type ConnectRouter, type HandlerContext } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { and, asc, count, desc, eq, gte, inArray, lt, type SQL } from "drizzle-orm";
import { subjectOffered } from "@/lib/onboarding-plan";
import { z } from "zod";
import { db, schema as s } from "@/db";
import {
  AnnouncementService, AttendanceService, FeeService, ResultService, SchoolService, StudentService, TimetableService,
} from "@educom/brain/api";
import { recordAttendance } from "../attendance-service";
import { paidByInvoice } from "../fees";
import { moderate } from "../moderation";
import { currentTerm, streamLabel, streamsOf, termsOf, visibleStreamIds } from "../queries";
import { DAYS, defaultTimetable, periodTime } from "../timetable";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { listStudents } from "./students";
import { recordCapRefusal } from "../export-guard";
import { reportCrossSchool } from "../cross-school";
import { emit } from "@/lib/webhooks";
import { closeQrRegister, getQrRegister, lifeRoutes, openQrRegister } from "./services-life";
import { batch1Routes } from "./services-batch1";
import { batch2Routes } from "./services-batch2";
import { batch3Routes } from "./services-batch3";
import { batch4Routes } from "./services-batch4";
import { batch5Routes } from "./services-batch5";
import { batch6Routes } from "./services-batch6";
import { batch7Routes } from "./services-batch7";
import { bankRoutes } from "./services-bank";
import { insightsRoutes } from "./services-insights";
import { networkRoutes } from "./services-network";
import { courseRoutes } from "./services-courses";
import { usageRoutes } from "./services-usage";
import { gameRoutes } from "./services-games";
import { competitionRoutes } from "./services-competitions";
import { questionRoutes } from "./services-questions";
import { topicRoutes } from "./services-topics";
import { practiceRoutes } from "./services-practice";
import { simRoutes } from "./services-sims";
import { officeRoutes } from "./services-office";
import { siteRoutes } from "./services-site";
import { languageRoutes } from "./services-language";
import { mailRoutes } from "./services-mail";
import { videoRoutes } from "./services-video";
import { aiRoutes } from "./services-ai";
import { consentRoutes } from "./services-consent";
import { linkRoutes } from "./services-links";
import { deviceRoutes } from "./services-devices";
import { sharedScreenRoutes } from "./services-screens";
import { runAction } from "./bridge";
import { COUNTRIES } from "../currency";
import { fxOf } from "../school-currency";
import { saveSchoolCountry } from "@/app/(app)/settings/actions";

/** The records-per-hour cap on personal records sent out through the API (C-EDU-033), counted per key. */
async function capRecords(hc: HandlerContext, source: string, n: number) {
  const call = callOf(hc);
  const refused = await recordCapRefusal(call.ctx, source, n, call.keyId);
  if (refused) throw new ConnectError(refused, Code.ResourceExhausted, { "educom-error": "record_limit" });
}

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const num = (v: string | null) => (v == null ? undefined : Number(v));
const NONE = "00000000-0000-0000-0000-000000000000";
const oneOf = <T extends string>(v: string | undefined, allowed: readonly T[], name: string): T | undefined => {
  if (!v) return undefined;
  if (!(allowed as readonly string[]).includes(v)) throw invalid(`${name} must be one of: ${allowed.join(", ")}.`);
  return v as T;
};
const day = (v: string | undefined, name: string, required = false) => {
  if (!v) {
    if (required) throw invalid(`${name} is required, as YYYY-MM-DD.`);
    return undefined;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw invalid(`${name} must be YYYY-MM-DD.`);
  return v;
};

const AUDIENCES = ["all", "staff", "parents", "students", "stream"] as const;
const announcementOut = (a: typeof s.announcements.$inferSelect) =>
  ({ id: a.id, title: a.title, body: a.body, audience: a.audience, classId: opt(a.streamId), channels: a.channels, createdAt: ts(a.createdAt) });

const markSchema = z.object({
  classId: z.uuid(),
  date: z.iso.date(),
  marks: z.array(z.object({ studentId: z.uuid(), status: z.enum(["present", "late", "absent", "excused"]), note: z.string().max(200).optional() })).min(1).max(200),
});

const postSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(2000),
  audience: z.enum(AUDIENCES),
  classId: z.uuid().optional(),
}).refine((v) => v.audience !== "stream" || !!v.classId, { path: ["classId"], message: "required when audience is 'stream'" });

export function routes(r: ConnectRouter) {
  lifeRoutes(r);
  batch1Routes(r);
  batch2Routes(r);
  batch3Routes(r);
  batch4Routes(r);
  batch5Routes(r);
  batch6Routes(r);
  batch7Routes(r);
  bankRoutes(r);
  insightsRoutes(r);
  networkRoutes(r);
  courseRoutes(r);
  usageRoutes(r);
  gameRoutes(r);
  practiceRoutes(r);
  questionRoutes(r);
  topicRoutes(r);
  competitionRoutes(r);
  simRoutes(r);
  officeRoutes(r);
  consentRoutes(r);
  linkRoutes(r);
  siteRoutes(r);
  languageRoutes(r);
  mailRoutes(r);
  videoRoutes(r);
  aiRoutes(r);
  deviceRoutes(r);
  sharedScreenRoutes(r);
  r.service(SchoolService, {
    async getSchool(_req, hc) {
      const sc = callOf(hc).ctx.school;
      const t = await currentTerm(sc.id);
      return {
        school: {
          id: sc.id, name: sc.name, code: sc.code, country: sc.country, currency: sc.currency,
          motto: opt(sc.motto), address: opt(sc.address), phone: opt(sc.phone), email: opt(sc.email),
          currentTerm: t ? { id: t.id, name: t.name, number: t.number, yearId: t.yearId, year: t.year, activeYear: true, startsOn: t.startsOn, endsOn: t.endsOn } : undefined,
        },
      };
    },
    async listTerms(_req, hc) {
      const terms = await termsOf(callOf(hc).ctx.school.id);
      return { terms: terms.map((t) => ({ id: t.id, name: t.name, number: t.number, yearId: t.yearId, year: t.year, activeYear: t.isActive, startsOn: t.startsOn, endsOn: t.endsOn })) };
    },
    async listClasses(_req, hc) {
      const rows = await streamsOf(callOf(hc).ctx.school.id);
      return { classes: rows.map((x) => ({ id: x.id, name: streamLabel(x), level: x.level, levelId: x.levelId, stream: x.name, stage: x.stage, capacity: opt(x.capacity), graduating: x.isFinal })) };
    },
    async listSubjects(_req, hc) {
      const rows = await db.select().from(s.subjects).where(eq(s.subjects.schoolId, callOf(hc).ctx.school.id)).orderBy(asc(s.subjects.name));
      return { subjects: rows.filter((x) => subjectOffered(x.stages)).map((x) => ({ id: x.id, name: x.name, code: opt(x.code), department: opt(x.department), category: opt(x.category), stages: x.stages })) };
    },
    async listCurrencies() {
      const fx = await fxOf();
      return {
        countries: COUNTRIES.map((c) => ({ country: c.code, countryName: c.name, currency: c.currency, currencyName: c.currencyName, dialCode: c.dial, ugxRate: c.currency === "UGX" ? 1 : fx.rates[c.currency] })),
        ratesSetOn: opt(fx.setOn),
      };
    },
    async setSchoolCountry(req, hc) {
      if (!req.country) throw invalid("country is required");
      const message = await runAction(saveSchoolCountry, { country: req.country.toUpperCase() });
      const sc = (await db.query.schools.findFirst({ where: eq(s.schools.id, callOf(hc).ctx.school.id) }))!;
      return { message, school: { id: sc.id, name: sc.name, code: sc.code, country: sc.country, currency: sc.currency, motto: opt(sc.motto), address: opt(sc.address), phone: opt(sc.phone), email: opt(sc.email) } };
    },
  });

  const studentOut = (x: Awaited<ReturnType<typeof listStudents>>["rows"][number]) => ({
    ...x, admissionNo: opt(x.admissionNo), otherNames: opt(x.otherNames), gender: opt(x.gender), dateOfBirth: opt(x.dateOfBirth),
    nationality: opt(x.nationality), studentType: opt(x.studentType), house: opt(x.house), class: opt(x.class), createdAt: ts(x.createdAt),
  });

  r.service(StudentService, {
    async listStudents(req, hc) {
      const p = page(req.page);
      const { rows, total } = await listStudents(callOf(hc).ctx, { status: req.status, classId: uuid(req.classId, "class_id"), q: req.query?.slice(0, 60) || undefined }, p);
      await capRecords(hc, "api.students", rows.length);
      return { students: rows.map(studentOut), page: pageInfo(p, rows.length, total) };
    },
    async getStudent(req, hc) {
      const id = uuid(req.id, "id", true)!;
      const { rows } = await listStudents(callOf(hc).ctx, { ids: [id] }, { limit: 1, offset: 0 });
      if (!rows[0]) { await reportCrossSchool(callOf(hc).ctx, "student", id, "the API"); throw notFound("No student with that id that this key can see."); }
      await capRecords(hc, "api.student", 1);
      return { student: studentOut(rows[0]) };
    },
  });

  r.service(ResultService, {
    async listResults(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      const where: SQL[] = [eq(s.assessments.schoolId, ctx.school.id), eq(s.assessments.termId, uuid(req.termId, "term_id", true)!), eq(s.assessments.status, "published")];
      const classId = uuid(req.classId, "class_id"), studentId = uuid(req.studentId, "student_id");
      if (classId) where.push(eq(s.assessments.streamId, classId));
      if (studentId) where.push(eq(s.assessments.studentId, studentId));
      const visible = await visibleStreamIds(ctx);
      if (visible) where.push(inArray(s.assessments.streamId, visible.length ? visible : [NONE]));
      const [rows, [{ n }]] = await Promise.all([
        db.select({ a: s.assessments, subject: s.subjects.name, code: s.subjects.code }).from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
          .where(and(...where)).orderBy(asc(s.assessments.studentId), asc(s.subjects.name)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.assessments).where(and(...where)),
      ]);
      await capRecords(hc, "api.results", rows.length);
      return {
        results: rows.map(({ a, subject, code }) => ({
          studentId: a.studentId, classId: a.streamId, termId: a.termId, subjectId: a.subjectId, subjectName: subject, subjectCode: opt(code),
          coursework: num(a.coursework), exam: num(a.exam), total: num(a.total), grade: opt(a.grade),
        })),
        page: pageInfo(p, rows.length, n),
      };
    },
  });

  r.service(AttendanceService, {
    openQrRegister: openQrRegister, getQrRegister: getQrRegister, closeQrRegister: closeQrRegister,
    async listAttendance(req, hc) {
      const { ctx } = callOf(hc);
      const where: SQL[] = [eq(s.attendance.schoolId, ctx.school.id), eq(s.attendance.date, day(req.date, "date", true)!)];
      const classId = uuid(req.classId, "class_id");
      if (classId) where.push(eq(s.attendance.streamId, classId));
      const visible = await visibleStreamIds(ctx);
      if (visible) where.push(inArray(s.attendance.streamId, visible.length ? visible : [NONE]));
      const rows = await db.select().from(s.attendance).where(and(...where)).orderBy(asc(s.attendance.streamId));
      await capRecords(hc, "api.attendance", rows.length);
      return { records: rows.map((x) => ({ studentId: x.studentId, classId: x.streamId, date: x.date, status: x.status, note: opt(x.note), updatedAt: ts(x.updatedAt) })) };
    },
    async markAttendance(req, hc) {
      const v = markSchema.parse({ classId: req.classId, date: req.date, marks: req.marks.map((m) => ({ studentId: m.studentId, status: m.status, note: m.note || undefined })) });
      const { count: saved } = await recordAttendance(callOf(hc).ctx, { streamId: v.classId, date: v.date, rows: v.marks.map((m) => ({ ...m, note: m.note })) });
      return { classId: v.classId, date: v.date, saved, skipped: v.marks.length - saved };
    },
  });

  r.service(FeeService, {
    async listInvoices(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      const where: SQL[] = [eq(s.invoices.schoolId, ctx.school.id)];
      const termId = uuid(req.termId, "term_id"), studentId = uuid(req.studentId, "student_id");
      if (termId) where.push(eq(s.invoices.termId, termId));
      if (studentId) where.push(eq(s.invoices.studentId, studentId));
      const status = oneOf(req.status, s.invoiceStatus.enumValues, "status");
      if (status) where.push(eq(s.invoices.status, status));
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.invoices).where(and(...where)).orderBy(desc(s.invoices.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.invoices).where(and(...where)),
      ]);
      const paid = await paidByInvoice(rows.map((x) => x.id));
      await capRecords(hc, "api.invoices", rows.length);
      return {
        invoices: rows.map((x) => {
          const due = x.amount - x.discount, got = paid.get(x.id) ?? 0;
          return {
            id: x.id, number: x.number, studentId: x.studentId, termId: x.termId, currency: ctx.school.currency,
            lines: x.lines.map((l) => ({ name: l.name, amount: BigInt(l.amount) })),
            amount: BigInt(x.amount), discount: BigInt(x.discount), paid: BigInt(got), balance: BigInt(Math.max(0, due - got)),
            dueOn: opt(x.dueOn), status: x.status, createdAt: ts(x.createdAt),
          };
        }),
        page: pageInfo(p, rows.length, n),
      };
    },
    async listPayments(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      const where: SQL[] = [eq(s.payments.schoolId, ctx.school.id)];
      const from = day(req.from, "from"), to = day(req.to, "to"), invoiceId = uuid(req.invoiceId, "invoice_id");
      if (from) where.push(gte(s.payments.createdAt, new Date(`${from}T00:00:00+03:00`)));
      if (to) where.push(lt(s.payments.createdAt, new Date(new Date(`${to}T00:00:00+03:00`).getTime() + 86_400_000)));
      if (invoiceId) where.push(eq(s.payments.invoiceId, invoiceId));
      const status = oneOf(req.status, s.paymentStatus.enumValues, "status");
      if (status) where.push(eq(s.payments.status, status));
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.payments).where(and(...where)).orderBy(desc(s.payments.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.payments).where(and(...where)),
      ]);
      await capRecords(hc, "api.payments", rows.length);
      return {
        payments: rows.map((x) => ({
          id: x.id, invoiceId: x.invoiceId, amount: BigInt(x.amount), currency: ctx.school.currency, method: x.method, status: x.status,
          receiptNo: opt(x.receiptNo), providerRef: opt(x.providerRef), clearedAt: ts(x.clearedAt), createdAt: ts(x.createdAt),
        })),
        page: pageInfo(p, rows.length, n),
      };
    },
  });

  r.service(TimetableService, {
    async listLessons(req, hc) {
      const { ctx } = callOf(hc);
      const where: SQL[] = [eq(s.timetableSlots.schoolId, ctx.school.id), eq(s.timetableSlots.termId, uuid(req.termId, "term_id", true)!)];
      const classId = uuid(req.classId, "class_id");
      if (classId) where.push(eq(s.timetableSlots.streamId, classId));
      const cfg = ctx.school.settings.timetable ?? defaultTimetable;
      const rows = await db.select({ t: s.timetableSlots, subject: s.subjects.name, teacher: s.users.name }).from(s.timetableSlots)
        .innerJoin(s.subjects, eq(s.subjects.id, s.timetableSlots.subjectId))
        .leftJoin(s.memberships, eq(s.memberships.id, s.timetableSlots.teacherId)).leftJoin(s.users, eq(s.users.id, s.memberships.userId))
        .where(and(...where)).orderBy(asc(s.timetableSlots.day), asc(s.timetableSlots.period));
      return {
        lessons: rows.map(({ t, subject, teacher }) => ({
          id: t.id, classId: t.streamId, day: t.day, dayName: DAYS[t.day - 1], period: t.period, startsAt: periodTime(t.period, cfg),
          subjectId: t.subjectId, subjectName: subject, teacher: opt(teacher), room: opt(t.room),
        })),
      };
    },
  });

  r.service(AnnouncementService, {
    async listAnnouncements(req, hc) {
      const { ctx } = callOf(hc), p = page(req.page);
      const where: SQL[] = [eq(s.announcements.schoolId, ctx.school.id)];
      const aud = oneOf(req.audience, AUDIENCES, "audience");
      if (aud) where.push(eq(s.announcements.audience, aud));
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.announcements).where(and(...where)).orderBy(desc(s.announcements.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.announcements).where(and(...where)),
      ]);
      return { announcements: rows.map(announcementOut), page: pageInfo(p, rows.length, n) };
    },
    async postAnnouncement(req, hc) {
      const { ctx } = callOf(hc);
      const v = postSchema.parse({ title: req.title, body: req.body, audience: req.audience, classId: req.classId || undefined });
      if (v.classId && !(await db.query.streams.findFirst({ where: and(eq(s.streams.id, v.classId), eq(s.streams.schoolId, ctx.school.id)) })))
        throw invalid("class_id is not a class in this school.");
      // Same content filter as the screen.
      const title = await moderate(ctx, "announcement", v.title), text = await moderate(ctx, "announcement", v.body);
      const [a] = await db.insert(s.announcements).values({ schoolId: ctx.school.id, title, body: text, audience: v.audience, streamId: v.classId ?? null, channels: ["app"], createdBy: ctx.user.id }).returning();
      await emit(ctx.school.id, "announcement.posted", { announcementId: a.id, audience: a.audience });
      return { announcement: announcementOut(a) };
    },
  });
}
