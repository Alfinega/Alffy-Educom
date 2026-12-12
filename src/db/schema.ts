import {
  pgTable, pgEnum, uuid, text, timestamp, boolean, integer, bigint, numeric, date, jsonb,
  uniqueIndex, index, primaryKey,
} from "drizzle-orm/pg-core";

/* ───────────── Enums ───────────── */

export const systemRole = pgEnum("system_role", ["system_master", "system_admin", "system_operator"]);
export const schoolRole = pgEnum("school_role", ["institution_admin", "hod", "staff", "student", "parent"]);
export const stage = pgEnum("stage", [
  "nursery", "primary", "lower_secondary", "upper_secondary", "tertiary", "vocational",
]);
export const studentStatus = pgEnum("student_status", [
  "draft", "consent_given", "active", "suspended", "graduated", "withdrawn", "pending",
]);
export const applicationStatus = pgEnum("application_status", [
  "applied", "under_review", "docs_missing", "interview_set", "interview_done",
  "payment_pending", "enrolled", "rejected",
]);
export const subjectCategory = pgEnum("subject_category", ["core", "elective", "extra"]);
export const assessmentStatus = pgEnum("assessment_status", ["draft", "submitted", "published"]);
export const enrolmentStatus = pgEnum("enrolment_status", ["active", "promoted", "repeated", "graduated", "withdrawn"]);
export const invoiceStatus = pgEnum("invoice_status", ["unpaid", "partial", "paid", "void"]);
export const paymentMethod = pgEnum("payment_method", ["mtn_momo", "airtel_money", "card", "bank", "cash"]);
export const paymentStatus = pgEnum("payment_status", ["pending", "cleared", "failed", "refunded"]);
export const ledgerAccount = pgEnum("ledger_account", ["escrow", "school_payable", "school_settled", "refunds"]);
export const settlementStatus = pgEnum("settlement_status", ["scheduled", "paid"]);

const ts = () => timestamp({ withTimezone: true });
const created = () => ts().notNull().defaultNow();

/* ───────────── Identity (central: one login for all schools) ───────────── */

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
  phone: text(),
  passwordHash: text().notNull(),
  systemRole: systemRole(),
  createdAt: created(),
  deletedAt: ts(),
});

export const sessions = pgTable("sessions", {
  id: text().primaryKey(), // sha256 of the cookie token
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  activeSchoolId: uuid(),
  expiresAt: ts().notNull(),
  createdAt: created(),
});

export const schools = pgTable("schools", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  code: text().notNull().unique(),
  country: text().notNull().default("UG"),
  currency: text().notNull().default("UGX"),
  motto: text(),
  address: text(),
  phone: text(),
  email: text(),
  settings: jsonb().$type<SchoolSettings>().notNull(),
  createdAt: created(),
});

export const memberships = pgTable("memberships", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  role: schoolRole().notNull(),
  department: text(), // HODs and staff, e.g. "Sciences", "Finance"
  attributes: jsonb().$type<{ finance?: boolean; title?: string }>().notNull().default({}),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.userId, t.schoolId, t.role)]);

/* ───────────── Academic structure ───────────── */

export const academicYears = pgTable("academic_years", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  startsOn: date().notNull(),
  endsOn: date().notNull(),
  isActive: boolean().notNull().default(false),
});

export const terms = pgTable("terms", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  yearId: uuid().notNull().references(() => academicYears.id, { onDelete: "cascade" }),
  name: text().notNull(),
  number: integer().notNull(),
  startsOn: date().notNull(),
  endsOn: date().notNull(),
});

export const levels = pgTable("levels", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  stage: stage().notNull(),
  name: text().notNull(), // P1, S4 ...
  sortOrder: integer().notNull(),
  isFinal: boolean().notNull().default(false), // graduating level (e.g. P7, S6)
});

export const streams = pgTable("streams", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  levelId: uuid().notNull().references(() => levels.id, { onDelete: "cascade" }),
  name: text().notNull(), // "East", "A"
  capacity: integer().notNull().default(50),
});

export const subjects = pgTable("subjects", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  code: text().notNull(),
  department: text().notNull(),
  category: subjectCategory().notNull().default("core"),
  stages: stage().array().notNull().default([]), // empty = offered at every stage
  weight: numeric({ precision: 4, scale: 2 }).notNull().default("1"),
});

export const teachingAssignments = pgTable("teaching_assignments", {
  membershipId: uuid().notNull().references(() => memberships.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.membershipId, t.streamId, t.subjectId] })]);

/* ───────────── Students, guardians, enrolment ───────────── */

export const students = pgTable("students", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().references(() => users.id),
  studentNo: text().notNull(),
  admissionNo: text().notNull(),
  firstName: text().notNull(),
  lastName: text().notNull(),
  otherNames: text(),
  gender: text().notNull(),
  dateOfBirth: date().notNull(),
  nationality: text().notNull(),
  nationalId: text(),
  photoUrl: text(),
  phone: text(),
  schoolEmail: text(),
  status: studentStatus().notNull().default("draft"),
  studentType: text().notNull().default("day"), // day | boarding
  house: text(),
  previousSchool: text(),
  transferReason: text(),
  health: jsonb().$type<Record<string, string>>().notNull().default({}),
  academicHistory: jsonb().$type<Record<string, string>>().notNull().default({}),
  logistics: jsonb().$type<{ transport?: string; boarding?: string; feePlan?: string; scholarshipPct?: number; paymentFrequency?: string }>().notNull().default({}),
  consents: jsonb().$type<Consents>(),
  createdAt: created(),
  deletedAt: ts(),
}, (t) => [uniqueIndex().on(t.schoolId, t.studentNo), uniqueIndex().on(t.schoolId, t.admissionNo)]);

export const guardians = pgTable("guardians", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().references(() => users.id),
  name: text().notNull(),
  relationship: text().notNull(),
  occupation: text(),
  phone: text().notNull(),
  email: text(),
});

export const studentGuardians = pgTable("student_guardians", {
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  guardianId: uuid().notNull().references(() => guardians.id, { onDelete: "cascade" }),
  isPrimaryFeePayer: boolean().notNull().default(false),
}, (t) => [primaryKey({ columns: [t.studentId, t.guardianId] })]);

export const enrolments = pgTable("enrolments", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  yearId: uuid().notNull().references(() => academicYears.id),
  streamId: uuid().notNull().references(() => streams.id),
  admittedOn: date().notNull(),
  status: enrolmentStatus().notNull().default("active"),
}, (t) => [uniqueIndex().on(t.studentId, t.yearId)]);

export const applications = pgTable("applications", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  ref: text().notNull(),
  status: applicationStatus().notNull().default("applied"),
  applicantName: text().notNull(),
  levelId: uuid().references(() => levels.id),
  data: jsonb().$type<Record<string, Record<string, string>>>().notNull(),
  interviewAt: ts(),
  decisionNote: text(),
  studentId: uuid().references(() => students.id),
  createdAt: created(),
  updatedAt: created(),
}, (t) => [uniqueIndex().on(t.schoolId, t.ref)]);

/* ───────────── Grading ───────────── */

export const assessments = pgTable("assessments", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  termId: uuid().notNull().references(() => terms.id),
  streamId: uuid().notNull().references(() => streams.id),
  subjectId: uuid().notNull().references(() => subjects.id),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  coursework: numeric({ precision: 5, scale: 2 }),
  exam: numeric({ precision: 5, scale: 2 }),
  total: numeric({ precision: 5, scale: 2 }),
  grade: text(),
  status: assessmentStatus().notNull().default("draft"),
  enteredBy: uuid().references(() => users.id),
  updatedAt: created(),
}, (t) => [uniqueIndex().on(t.termId, t.studentId, t.subjectId), index().on(t.termId, t.streamId)]);

export const gradeCorrections = pgTable("grade_corrections", {
  id: uuid().primaryKey().defaultRandom(),
  assessmentId: uuid().notNull().references(() => assessments.id, { onDelete: "cascade" }),
  oldTotal: numeric({ precision: 5, scale: 2 }),
  newTotal: numeric({ precision: 5, scale: 2 }),
  oldGrade: text(),
  newGrade: text(),
  reason: text().notNull(),
  byUserId: uuid().notNull().references(() => users.id),
  createdAt: created(),
});

export const promotionRuns = pgTable("promotion_runs", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  fromYearId: uuid().notNull().references(() => academicYears.id),
  toYearId: uuid().notNull().references(() => academicYears.id),
  streamId: uuid().notNull().references(() => streams.id),
  results: jsonb().$type<PromotionResult[]>().notNull(),
  byUserId: uuid().notNull().references(() => users.id),
  createdAt: created(),
});

/* ───────────── Fees and escrow ledger (amounts in whole UGX) ───────────── */

const money = () => bigint({ mode: "number" });

export const feeItems = pgTable("fee_items", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  termId: uuid().notNull().references(() => terms.id),
  levelId: uuid().references(() => levels.id), // null = all levels
  studentType: text(), // null = all, "day" | "boarding"
  name: text().notNull(),
  amount: money().notNull(),
});

export const invoices = pgTable("invoices", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id),
  termId: uuid().notNull().references(() => terms.id),
  number: text().notNull(),
  lines: jsonb().$type<{ name: string; amount: number }[]>().notNull(),
  amount: money().notNull(),
  discount: money().notNull().default(0),
  dueOn: date().notNull(),
  status: invoiceStatus().notNull().default("unpaid"),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.schoolId, t.number), uniqueIndex().on(t.studentId, t.termId)]);

export const payments = pgTable("payments", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  invoiceId: uuid().notNull().references(() => invoices.id),
  amount: money().notNull(),
  method: paymentMethod().notNull(),
  payerPhone: text(),
  providerRef: text().unique(),
  receiptNo: text(),
  status: paymentStatus().notNull().default("pending"),
  clearedAt: ts(),
  recordedBy: uuid().references(() => users.id),
  createdAt: created(),
});

export const settlements = pgTable("settlements", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  amount: money().notNull(),
  status: settlementStatus().notNull().default("scheduled"),
  scheduledFor: date().notNull(),
  paidAt: ts(),
  createdAt: created(),
});

/** Double-entry: every txnId's entries sum to zero. Balances are always calculated, never stored. */
export const ledgerEntries = pgTable("ledger_entries", {
  id: uuid().primaryKey().defaultRandom(),
  txnId: uuid().notNull(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  account: ledgerAccount().notNull(),
  amount: money().notNull(), // signed: + debit, - credit
  paymentId: uuid().references(() => payments.id),
  settlementId: uuid().references(() => settlements.id),
  memo: text().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.account)]);

/* ───────────── Audit ───────────── */

export const auditLogs = pgTable("audit_logs", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid(),
  userId: uuid(),
  action: text().notNull(),
  entity: text().notNull(),
  entityId: text(),
  meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.createdAt)]);

/* ───────────── JSON types ───────────── */

export type GradeBand = { grade: string; min: number; points: number; remark: string };

export type SchoolSettings = {
  grading: {
    courseworkWeight: number; // percent, exam = 100 - coursework
    passMark: number;
    scale: GradeBand[];
    publishing: "admin_approval" | "auto";
    lockAfterSubmit: boolean;
  };
  promotion: {
    minAverage: number;
    maxFailedSubjects: number;
    distinctionAverage: number;
    coreMustPass: boolean;
    mode: "automatic" | "manual";
  };
  houses: string[];
  receiptPrefix: string;
  settlementDelayDays: number; // working days after clearing
  /** Timetable shape. Assumption: 8 periods of 40 minutes from 08:00, Monday to Friday. */
  timetable?: { periodsPerDay: number; startTime: string; periodMinutes: number };
  attendance?: { alertParentsOnAbsence: boolean; alertOnLate: boolean };
  /** Prepaid SMS credits. One credit per 160 characters per recipient. */
  smsCredits?: number;
};

export type Consents = {
  enrolment: boolean;
  dataPrivacy: boolean;
  media: boolean;
  crossBorderStorage: boolean;
  givenBy: string;
  givenAt: string;
};

export type PromotionResult = {
  studentId: string;
  name: string;
  average: number | null;
  failed: number;
  failedCore: string[];
  decision: "promote" | "repeat" | "graduate" | "no_results";
  distinction: boolean;
  override?: boolean;
};

/* ───────────── Batch 1: daily school life ───────────── */

export const attendanceStatus = pgEnum("attendance_status", ["present", "late", "absent", "excused"]);

export const attendance = pgTable("attendance", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  date: date().notNull(),
  status: attendanceStatus().notNull(),
  note: text(),
  markedBy: uuid().references(() => users.id),
  updatedAt: created(),
}, (t) => [uniqueIndex().on(t.studentId, t.date), index().on(t.streamId, t.date)]);

/** One lesson slot. Clash rules: a stream, a teacher and a room can each be in one place per (term, day, period). */
export const timetableSlots = pgTable("timetable_slots", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  termId: uuid().notNull().references(() => terms.id),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  teacherId: uuid().references(() => memberships.id, { onDelete: "set null" }),
  day: integer().notNull(), // 1 = Monday … 5 = Friday
  period: integer().notNull(), // 1 … periodsPerDay
  room: text(),
}, (t) => [uniqueIndex().on(t.termId, t.streamId, t.day, t.period), index().on(t.termId, t.teacherId)]);

export const announcements = pgTable("announcements", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  title: text().notNull(),
  body: text().notNull(),
  audience: text().notNull(), // all | staff | parents | students | stream
  streamId: uuid().references(() => streams.id),
  channels: text().array().notNull().default(["app"]), // app | sms | email
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.createdAt)]);

export const outboxStatus = pgEnum("outbox_status", ["queued", "sent", "failed"]);

/** Every SMS and email EDUCOM sends, with its delivery state (decision: SMS credit tracking + delivery reports). */
export const outbox = pgTable("outbox", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  announcementId: uuid().references(() => announcements.id, { onDelete: "set null" }),
  channel: text().notNull(), // sms | email
  to: text().notNull(),
  subject: text(),
  body: text().notNull(),
  kind: text().notNull().default("broadcast"), // broadcast | absence_alert | system
  status: outboxStatus().notNull().default("queued"),
  providerRef: text(),
  credits: integer().notNull().default(0),
  error: text(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.createdAt)]);
