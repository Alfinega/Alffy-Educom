import {
  pgTable, pgEnum, uuid, text, timestamp, boolean, integer, bigint, numeric, date, jsonb, doublePrecision,
  uniqueIndex, index, primaryKey, check, type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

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
/** Curriculum a class level follows (curriculum step 1): marks-based, or Uganda's competency-based Lower Secondary Curriculum. */
export const curriculumModel = pgEnum("curriculum_model", ["marks", "lsc"]);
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
  /** Better Auth username plugin (C-EDU-052): students without an email sign in with a username made from the school code and admission number. */
  username: text().unique(),
  displayUsername: text(),
  /** A student's first password, sealed, so the school can print it until the student chooses their own (C-EDU-052). */
  startingPassword: text(),
  name: text().notNull(),
  phone: text(),
  systemRole: systemRole(),
  /** For System Operators: their job function (spec 3.1): dba | security | support | data_entry. */
  systemFunction: text(),
  createdAt: created(),
  deletedAt: ts(),
  /* Better Auth (2026-12-13): the password lives in accounts (provider "credential"), two-step secrets in two_factors. */
  emailVerified: boolean().notNull().default(false),
  image: text(),
  updatedAt: created(),
  twoFactorEnabled: boolean().default(false),
  /* Security (batch 3) */
  mustChangePassword: boolean().notNull().default(false),
  language: text(), // C-EDU-087: the person's chosen language (en, sw, fr, lg, ar); null = the browser's
  mfaRequired: boolean().notNull().default(false), // the "2FA flag" an admin can set
  failedLogins: integer().notNull().default(0),
  firstFailedAt: ts(),
  lockedUntil: ts(),
  lastLoginAt: ts(),
  /** A break-glass account (C-EDU-055): can sign in only while BREAK_GLASS_UNTIL is set in the future, for an hour at a time, and every use alerts EDUCOM staff. */
  breakGlass: boolean().notNull().default(false),
  /** Where the last sign-in came from, by Vercel's network location (C-EDU-054), to spot impossible travel. */
  lastLoginLat: doublePrecision(),
  lastLoginLon: doublePrecision(),
  lastLoginCountry: text(),
  lastLoginCity: text(),
  /** Notification settings (C-EDU-017): school notice topics this person switched off. Safety notices ignore it. */
  mutedTopics: text().array().notNull().default([]),
});

/** Better Auth sessions. The cookie holds the token; id is a separate uuid. */
export const sessions = pgTable("sessions", {
  id: text().primaryKey(),
  token: text().notNull().unique(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  activeSchoolId: uuid(),
  expiresAt: ts().notNull(),
  createdAt: created(),
  updatedAt: created(),
  ip: text(),
  userAgent: text(),
  lastSeenAt: ts(),
  /** Set on a support (impersonation) session: who is really signed in, and the approved request it runs under. */
  impersonatedBy: uuid().references(() => users.id, { onDelete: "cascade" }),
  impersonationId: uuid(),
}, (t) => [index().on(t.userId)]);

/** Better Auth sign-in methods. Email + password is providerId "credential" with accountId = user id. */
export const accounts = pgTable("accounts", {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: ts(),
  refreshTokenExpiresAt: ts(),
  scope: text(),
  password: text(),
  createdAt: created(),
  updatedAt: created(),
}, (t) => [index().on(t.userId), uniqueIndex().on(t.providerId, t.accountId)]);

export const verifications = pgTable("verifications", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: ts().notNull(),
  createdAt: created(),
  updatedAt: created(),
}, (t) => [index().on(t.identifier)]);

/** Better Auth two-factor plugin: TOTP secret and backup codes, encrypted with BETTER_AUTH_SECRET. */
export const twoFactors = pgTable("two_factors", {
  id: text().primaryKey(),
  secret: text().notNull(),
  backupCodes: text().notNull(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  verified: boolean().default(true),
  failedVerificationCount: integer().default(0),
  lockedUntil: ts(),
}, (t) => [index().on(t.userId), index().on(t.secret)]);

/** Better Auth passkey plugin (C-EDU-051): WebAuthn credentials. Only the public key is stored; the private key never leaves the person's device. */
export const passkeys = pgTable("passkeys", {
  id: text().primaryKey(),
  name: text(),
  publicKey: text().notNull(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  credentialID: text("credential_id").notNull().unique(),
  counter: integer().notNull().default(0),
  deviceType: text().notNull(),
  backedUp: boolean().notNull().default(false),
  transports: text(),
  createdAt: ts().defaultNow(),
  aaguid: text(),
  lastUsedAt: ts(),
}, (t) => [index().on(t.userId)]);

/** Better Auth api-key plugin. Only a hash of the key is stored. referenceId = the user who made it; metadata.schoolId = the school it acts in. */
export const apiKeys = pgTable("api_keys", {
  id: text().primaryKey(),
  configId: text().notNull().default("default"),
  name: text(),
  start: text(),
  referenceId: text().notNull(),
  prefix: text(),
  key: text().notNull(),
  refillInterval: integer(),
  refillAmount: integer(),
  lastRefillAt: ts(),
  enabled: boolean().default(true),
  rateLimitEnabled: boolean().default(true),
  rateLimitTimeWindow: integer(),
  rateLimitMax: integer(),
  requestCount: integer().default(0),
  remaining: integer(),
  lastRequest: ts(),
  expiresAt: ts(),
  createdAt: created(),
  updatedAt: created(),
  permissions: text(),
  metadata: text(),
}, (t) => [index().on(t.referenceId), index().on(t.key)]);

export const rateLimits = pgTable("rate_limits", {
  id: text().primaryKey(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint({ mode: "number" }).notNull(),
});

/** Demo requests from the public website. */
export const leads = pgTable("leads", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  email: text().notNull(),
  phone: text(),
  school: text().notNull(),
  role: text(),
  students: integer(),
  message: text(),
  createdAt: created(),
});

/** Questions sent through the public contact form (anything that isn't a demo request). */
export const inquiries = pgTable("inquiries", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  email: text().notNull(),
  phone: text(),
  organisation: text(),
  topic: text().notNull(),
  message: text().notNull(),
  ip: text(),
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
  unebCentreNo: text(), // UNEB examination centre number
  createdAt: created(),
});

/* Data protection (decision D-012: Uganda's Data Protection and Privacy Act 2019). Records the school or EDUCOM keeps of
   requests from people about their data, and of data breaches. Legal deadlines are set by the school's adviser, not hard-coded. */
export const dataRequestKind = pgEnum("data_request_kind", ["access", "correction", "deletion", "objection", "other"]);
export const dataRequestStatus = pgEnum("data_request_status", ["open", "in_progress", "completed", "refused"]);

export const dataRequests = pgTable("data_requests", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }), // null = made to EDUCOM itself
  requesterName: text().notNull(),
  requesterContact: text().notNull(),
  relation: text().notNull(), // self | parent | guardian | staff | other
  aboutName: text(), // whose data, when not the requester
  kind: dataRequestKind().notNull(),
  details: text().notNull(),
  receivedOn: date().notNull(),
  dueOn: date().notNull(),
  status: dataRequestStatus().notNull().default("open"),
  outcome: text(),
  handledBy: uuid().references(() => users.id),
  closedAt: ts(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status)]);

export const dataBreaches = pgTable("data_breaches", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }), // null = platform-wide
  discoveredAt: ts().notNull(),
  summary: text().notNull(),
  dataKinds: text().array().notNull().default([]), // e.g. names, contacts, health, IDs, grades, money
  peopleAffected: integer(),
  containment: text(),
  reportedToRegulatorAt: ts(), // Personal Data Protection Office
  peopleNotifiedAt: ts(),
  closedAt: ts(),
  recordedBy: uuid().references(() => users.id),
  createdAt: created(),
});

/* School subscriptions (spec 4.4; five priced tiers chosen 19 Dec 2026). Amounts in whole UGX; USD kept for reference. */
export const subscriptionStatus = pgEnum("subscription_status", ["trialing", "active", "past_due", "suspended", "cancelled"]);
export const platformInvoiceStatus = pgEnum("platform_invoice_status", ["unpaid", "paid", "void"]);

export const subscriptionPlans = pgTable("subscription_plans", {
  id: uuid().primaryKey().defaultRandom(),
  code: text().notNull().unique(), // trial | basic | standard | premium | enterprise
  name: text().notNull(),
  priceMonthlyUsd: integer(), // null = free (trial) or custom (enterprise)
  priceMonthlyUgx: bigint({ mode: "number" }), // what EDUCOM invoices; null = free or custom
  maxStudents: integer(), // null = unlimited
  maxStaff: integer(), // null = unlimited
  trialDays: integer(), // set on the trial plan only
  features: jsonb().$type<string[]>().notNull().default([]), // module keys this plan includes; empty = every module
  isActive: boolean().notNull().default(true),
  sortOrder: integer().notNull().default(0),
  updatedAt: created(),
});

/** API calls a school's keys made in a Kampala day (C-EDU-079), for the daily limit of its API plan. */
export const apiUsage = pgTable("api_usage", {
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  day: date().notNull(),
  calls: integer().notNull().default(0),
}, (t) => [primaryKey({ columns: [t.schoolId, t.day] })]);

/** Personal records that left EDUCOM through a download or an API list (C-EDU-033), for the records-per-hour cap. */
export const recordReads = pgTable("record_reads", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  keyId: text(), // API key id when the records went out through the API
  source: text().notNull(),
  records: integer().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.userId, t.createdAt), index().on(t.keyId, t.createdAt)]);

/** EDUCOM-wide settings kept as JSON by key (C-EDU-032). "billing" holds VatSettings from billing-rules.ts. */
export const platformSettings = pgTable("platform_settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: created(),
});

export const schoolSubscriptions = pgTable("school_subscriptions", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().unique().references(() => schools.id, { onDelete: "cascade" }),
  planId: uuid().notNull().references(() => subscriptionPlans.id),
  status: subscriptionStatus().notNull().default("trialing"),
  cycle: text().notNull().default("monthly"), // monthly | annual
  trialEndsOn: date(), // null on a trial = open-ended (pilot schools)
  currentPeriodStart: date(),
  currentPeriodEnd: date(),
  customPriceUgx: bigint({ mode: "number" }), // Enterprise or an agreed price; overrides the plan price
  note: text(),
  createdAt: created(),
  updatedAt: created(),
});

export const platformInvoices = pgTable("platform_invoices", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  subscriptionId: uuid().notNull().references(() => schoolSubscriptions.id, { onDelete: "cascade" }),
  number: text().notNull().unique(),
  planName: text().notNull(),
  periodStart: date().notNull(),
  periodEnd: date().notNull(),
  amount: bigint({ mode: "number" }).notNull(), // total due, VAT included
  /** VAT (C-EDU-032): the amount before VAT and the VAT itself; vatRate 0 = no VAT charged. Older invoices: subtotal = amount. */
  subtotal: bigint({ mode: "number" }),
  vatRate: numeric({ precision: 5, scale: 2 }).notNull().default("0"),
  vatAmount: bigint({ mode: "number" }).notNull().default(0),
  dueOn: date().notNull(),
  status: platformInvoiceStatus().notNull().default("unpaid"),
  paidAt: ts(),
  paymentMethod: text(), // bank | mtn_momo | airtel_money | cash
  paymentRef: text(),
  recordedBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status), uniqueIndex().on(t.subscriptionId, t.periodStart)]);

/* Payout accounts and identity checks (C-EDU-048). Where EDUCOM pays a school's fees out of escrow. A school admin asks
   for an account; EDUCOM staff check the school's identity and the account before it can be used, and a changed account
   can only be used 48 hours after it is checked, so a hijacked admin account can't redirect money at once. */
export const payoutAccountStatus = pgEnum("payout_account_status", ["pending", "verified", "rejected", "replaced"]);
export type PayoutChecks = { registrationNo: string; tin: string; nameMatches: boolean; howConfirmed: string };
export const payoutAccounts = pgTable("payout_accounts", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  method: text().notNull(), // bank | mtn_momo | airtel_money
  bankName: text(),
  branch: text(),
  accountName: text().notNull(),
  accountNumber: text().notNull(), // bank account number, or the mobile money number
  registrationNo: text(), // as given by the school (Ministry registration or licence number)
  tin: text(),
  status: payoutAccountStatus().notNull().default("pending"),
  requestedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  checkedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  checkedAt: ts(),
  checks: jsonb().$type<PayoutChecks>(),
  rejectReason: text(),
  usableFrom: ts(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status)]);

/* Per-country clearance registry (C-EDU-048). Collecting and holding money for schools needs a licence or a licensed
   partner in each country. Until a country is marked cleared, real mobile money stays off there (the sandbox still works). */
export const countryClearances = pgTable("country_clearances", {
  country: text().primaryKey(), // ISO code, e.g. UG
  paymentsCleared: boolean().notNull().default(false),
  route: text(), // e.g. "Bank of Uganda payment licence" or "partner collection account"
  reference: text(),
  clearedOn: date({ mode: "string" }),
  note: text(),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: created(),
});

/* Money-laundering monitoring (C-EDU-049). Alerts from rules over money coming in, for EDUCOM staff to review. */
export const amlStatus = pgEnum("aml_status", ["open", "cleared", "reported"]);
export const amlAlerts = pgTable("aml_alerts", {
  id: uuid().primaryKey().defaultRandom(),
  key: text().notNull().unique(), // rule plus what it was about, so a rerun never repeats an alert
  rule: text().notNull(),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }),
  phone: text(),
  amount: bigint({ mode: "number" }).notNull(),
  subjects: jsonb().$type<string[]>().notNull(),
  details: text().notNull(),
  status: amlStatus().notNull().default("open"),
  decidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  decidedAt: ts(),
  note: text(),
  createdAt: created(),
}, (t) => [index().on(t.status)]);

/* Paying EDUCOM (C-EDU-047): a school pays one of EDUCOM's invoices in the app, or buys SMS credits. A mobile money
   payment clears when the provider confirms it; a bank or cash payment, or any payment while no mobile money account is
   connected, waits for EDUCOM staff to confirm the money arrived. */
export const platformPaymentKind = pgEnum("platform_payment_kind", ["invoice", "sms_credits", "api_plan"]);
export const platformPaymentStatus = pgEnum("platform_payment_status", ["pending", "paid", "failed", "cancelled"]);
export const platformPayments = pgTable("platform_payments", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  kind: platformPaymentKind().notNull(),
  invoiceId: uuid().references(() => platformInvoices.id, { onDelete: "set null" }),
  credits: integer(), // sms_credits only
  apiPlan: text(), // api_plan only: developer | business (C-EDU-079)
  amount: bigint({ mode: "number" }).notNull(), // total, VAT included
  vatAmount: bigint({ mode: "number" }).notNull().default(0),
  reference: text().notNull().unique(), // what the school quotes when paying, e.g. SMS-7K2Q9M4X or the invoice number
  method: text().notNull(), // mtn_momo | airtel_money | bank
  payerPhone: text(),
  providerRef: text().unique(),
  status: platformPaymentStatus().notNull().default("pending"),
  requestedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  decidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  decidedAt: ts(),
  note: text(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status), index().on(t.status)]);

/* Multi-campus (decision D-010, 2026-12-19): a school can run several campuses. Classes (streams), staff, fees,
   hostels and routes can belong to one campus; null on those rows means "every campus". */
export const campuses = pgTable("campuses", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  code: text().notNull(), // short code, e.g. "MAIN", "NTD"
  address: text(),
  phone: text(),
  district: text(), // Uganda: district, e.g. "Kampala", "Wakiso"
  isMain: boolean().notNull().default(false),
  unebCentreNo: text(), // set when a campus is its own UNEB centre; otherwise the school's applies
  createdAt: created(),
}, (t) => [
  uniqueIndex().on(t.schoolId, t.code), uniqueIndex().on(t.schoolId, t.name),
  uniqueIndex("campuses_one_main_per_school").on(t.schoolId).where(sql`${t.isMain}`),
]);

/** The school's departments. memberships.department and subjects.department keep the name, so renames update both. */
export const departments = pgTable("departments", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }), // null = school-wide
  name: text().notNull(),
  kind: text().notNull().default("academic"), // academic | office
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.schoolId, t.name)]);

export const memberships = pgTable("memberships", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  role: schoolRole().notNull(),
  department: text(), // HODs and staff, e.g. "Sciences", "Finance"
  /** Home campus for staff, HODs and campus admins. null = every campus. */
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }),
  attributes: jsonb().$type<{ finance?: boolean; title?: string; safeguardingLead?: boolean }>().notNull().default({}),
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
  curriculum: curriculumModel().notNull().default("marks"),
});

export const streams = pgTable("streams", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  levelId: uuid().notNull().references(() => levels.id, { onDelete: "cascade" }),
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }),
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
  unebCode: text(),
  lscCompulsoryLower: boolean().notNull().default(false), // compulsory in S1 and S2
  lscCompulsoryUpper: boolean().notNull().default(false), // compulsory in S3 and S4
  lscElectiveGroup: text().$type<"practical" | "language" | "religious">(), // elective group in S3 and S4
}, (t) => [check("subjects_lsc_elective_group", sql`${t.lscElectiveGroup} in ('practical', 'language', 'religious')`)]);

/* Curriculum step 2 (C-EDU-020): each subject's syllabus as topics per class level and term, each with a competency and
   learning outcomes tagged k (knowledge), u (understanding), s (skills), v (values), gs (generic skills). */
export const curriculumTopics = pgTable("curriculum_topics", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  levelId: uuid().notNull().references(() => levels.id, { onDelete: "cascade" }),
  term: integer().notNull(), // 1 to 3
  theme: text(),
  title: text().notNull(),
  competency: text().notNull(),
  periods: integer(),
  sortOrder: integer().notNull().default(0),
  createdAt: created(),
}, (t) => [
  uniqueIndex("curriculum_topics_unique").on(t.subjectId, t.levelId, t.term, t.title),
  index().on(t.schoolId, t.subjectId, t.levelId),
  check("curriculum_topics_term", sql`${t.term} between 1 and 3`),
  check("curriculum_topics_periods", sql`${t.periods} is null or ${t.periods} between 1 and 200`),
]);

export const learningOutcomes = pgTable("learning_outcomes", {
  id: uuid().primaryKey().defaultRandom(),
  topicId: uuid().notNull().references(() => curriculumTopics.id, { onDelete: "cascade" }),
  subtopic: text(),
  text: text().notNull(),
  kinds: text().array().notNull().default([]), // subset of k, u, s, v, gs
  sortOrder: integer().notNull().default(0),
}, (t) => [
  uniqueIndex("learning_outcomes_unique").on(t.topicId, t.text),
  check("learning_outcomes_kinds", sql`${t.kinds} <@ array['k','u','s','v','gs']::text[]`),
]);

/* Elective subjects a learner takes in S3 and S4 (UNEB needs the same subjects from S3 to the exam). Compulsory subjects
   are implied by the subject list. Changing a choice once the learner is in S4 needs an admin and a reason. */
export const studentElectives = pgTable("student_electives", {
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  chosenBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.studentId, t.subjectId] }), index().on(t.schoolId)]);

/* Competency-based gradebook (curriculum step 3). Scores are on NCDC's 0 to 3 scale to one decimal. */

/**
 * What each lesson covered (C-EDU-117): one row per class, topic and day. A topic is covered once any of its lessons
 * says it finished the topic. Kept per school year, so next year's class starts with nothing covered.
 */
export const topicLessons = pgTable("topic_lessons", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  yearId: uuid().notNull().references(() => academicYears.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  topicId: uuid().notNull().references(() => curriculumTopics.id, { onDelete: "cascade" }),
  taughtOn: date().notNull(),
  note: text().notNull().default(""),
  finished: boolean().notNull().default(false),
  recordedBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [uniqueIndex("topic_lessons_unique").on(t.yearId, t.streamId, t.topicId, t.taughtOn), index().on(t.topicId)]);

/** One subject, class and term's competency sheet: draft until submitted, then published by the HOD or an admin. */
export const lscSheets = pgTable("lsc_sheets", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  termId: uuid().notNull().references(() => terms.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  status: assessmentStatus().notNull().default("draft"),
  updatedBy: uuid().references(() => users.id),
  updatedAt: created(),
  publishedAt: ts(),
}, (t) => [uniqueIndex("lsc_sheets_unique").on(t.termId, t.streamId, t.subjectId)]);

/** A learner's score for one topic (its Activity of Integration) in a term. */
export const competencyScores = pgTable("competency_scores", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  sheetId: uuid().notNull().references(() => lscSheets.id, { onDelete: "cascade" }),
  topicId: uuid().notNull().references(() => curriculumTopics.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  score: numeric({ precision: 2, scale: 1 }).notNull(),
  enteredBy: uuid().references(() => users.id),
  updatedAt: created(),
}, (t) => [
  uniqueIndex("competency_scores_unique").on(t.sheetId, t.topicId, t.studentId),
  index().on(t.studentId),
  check("competency_scores_range", sql`${t.score} between 0 and 3`),
]);

/** Per learner, subject and term: the generic skills comment, a remark, and (in the last term) the end-of-year assessment score. */
export const lscSubjectNotes = pgTable("lsc_subject_notes", {
  sheetId: uuid().notNull().references(() => lscSheets.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  genericSkills: text(),
  remark: text(),
  endOfYear: numeric({ precision: 2, scale: 1 }),
  updatedAt: created(),
}, (t) => [
  primaryKey({ columns: [t.sheetId, t.studentId] }),
  check("lsc_subject_notes_eoy", sql`${t.endOfYear} is null or ${t.endOfYear} between 0 and 3`),
]);

/** Project work. One project per learner can be marked as the one sent to UNEB (S3 or S4). */
export const learnerProjects = pgTable("learner_projects", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  termId: uuid().notNull().references(() => terms.id),
  subjectId: uuid().references(() => subjects.id, { onDelete: "set null" }),
  title: text().notNull(),
  implementation: numeric({ precision: 2, scale: 1 }),
  reporting: numeric({ precision: 2, scale: 1 }),
  dissemination: numeric({ precision: 2, scale: 1 }),
  score: numeric({ precision: 2, scale: 1 }),
  forUneb: boolean().notNull().default(false),
  enteredBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [
  index().on(t.schoolId, t.studentId),
  uniqueIndex("learner_projects_one_uneb").on(t.studentId).where(sql`${t.forUneb}`),
  check("learner_projects_scores", sql`coalesce(${t.implementation}, 0) between 0 and 3 and coalesce(${t.reporting}, 0) between 0 and 3 and coalesce(${t.dissemination}, 0) between 0 and 3 and coalesce(${t.score}, 0) between 0 and 3`),
]);

/**
 * What UNEB awarded a UCE candidate (curriculum step 4, gap item 14): A to E per subject, the project grade on its own,
 * and Result 1, 2 or 3. Typed in by the school from UNEB's release; EDUCOM never works these out (cut-offs aren't public).
 * grades holds the subject's code and name as they were, so the record still reads if a subject is renamed later.
 */
export const unebResults = pgTable("uneb_results", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  yearId: uuid().notNull().references(() => academicYears.id, { onDelete: "cascade" }), // the S4 year the candidate sat UCE
  indexNo: text(),
  result: integer(),
  projectGrade: text(),
  grades: jsonb().$type<{ subjectId: string; code: string; name: string; grade: string }[]>().notNull().default([]),
  enteredBy: uuid().references(() => users.id),
  updatedAt: created(),
}, (t) => [
  uniqueIndex("uneb_results_unique").on(t.studentId, t.yearId),
  index().on(t.schoolId, t.yearId),
  check("uneb_results_result", sql`${t.result} is null or ${t.result} between 1 and 3`),
  check("uneb_results_project", sql`${t.projectGrade} is null or ${t.projectGrade} in ('A', 'B', 'C', 'D', 'E')`),
]);

/**
 * A class's continuous assessment marked as sent to UNEB for a year (curriculum step 5, gap item 18). While a row has no
 * unlockedAt, the counted terms' competency sheets and the UNEB project of that class can't change. Unlocking needs a reason.
 */
export const unebSubmissions = pgTable("uneb_submissions", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  yearId: uuid().notNull().references(() => academicYears.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  terms: integer().array().notNull(),
  submittedBy: uuid().references(() => users.id),
  submittedAt: created(),
  unlockedBy: uuid().references(() => users.id),
  unlockedAt: ts(),
  unlockReason: text(),
}, (t) => [
  uniqueIndex("uneb_submissions_open").on(t.streamId, t.yearId).where(sql`${t.unlockedAt} is null`),
  index().on(t.schoolId, t.yearId),
]);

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
  lin: text(), // Learner Identification Number
  unebIndexNo: text(), // UNEB candidate index number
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
  /* Biodata (C-EDU-052), fields listed in lib/biodata-fields.ts. profile is plain; private is one sealed value { _sealed }. */
  profile: jsonb().$type<Record<string, string>>().notNull().default({}),
  private: jsonb().$type<Record<string, string>>().notNull().default({}),
  /** When the student first joined this school, for students who were here before EDUCOM. */
  joinedOn: date(),
  /** The class they joined in, e.g. S1. */
  entryClass: text(),
  createdAt: created(),
  deletedAt: ts(),
}, (t) => [
  uniqueIndex().on(t.schoolId, t.studentNo), uniqueIndex().on(t.schoolId, t.admissionNo),
  uniqueIndex("students_school_lin").on(t.schoolId, t.lin).where(sql`${t.lin} is not null`),
  uniqueIndex("students_school_uneb_index").on(t.schoolId, t.unebIndexNo).where(sql`${t.unebIndexNo} is not null`),
]);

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

/** Tests a class sits in a term, for one subject (C-EDU-122). Together, by weight, they make the coursework mark in assessments. */
export const classTests = pgTable("class_tests", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  termId: uuid().notNull().references(() => terms.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  name: text().notNull(),
  maxMark: integer().notNull(),
  /** Set against the other tests: 20 counts twice as much as 10. */
  weight: integer().notNull(),
  takenOn: date(),
  sort: integer().notNull().default(0),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.termId, t.streamId, t.subjectId, t.name), index().on(t.schoolId)]);

export const classTestMarks = pgTable("class_test_marks", {
  testId: uuid().notNull().references(() => classTests.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  mark: numeric({ precision: 6, scale: 2 }).notNull(),
  enteredBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: created(),
}, (t) => [primaryKey({ columns: [t.testId, t.studentId] }), index().on(t.studentId)]);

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

/** Carried subjects to resit in the next year (C-EDU-031, R-EDU-016): made when a promotion carries a subject, then marked by the school. */
export const resitStatus = pgEnum("resit_status", ["pending", "passed", "failed", "waived"]);

export const resits = pgTable("resits", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  subjectName: text().notNull(),
  fromYearId: uuid().notNull().references(() => academicYears.id),
  toYearId: uuid().notNull().references(() => academicYears.id),
  runId: uuid().references(() => promotionRuns.id, { onDelete: "set null" }),
  status: resitStatus().notNull().default("pending"),
  note: text(),
  resolvedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  resolvedAt: ts(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status), uniqueIndex("resits_unique").on(t.studentId, t.subjectName, t.toYearId)]);

/* ───────────── Fees and escrow ledger (amounts in whole UGX) ───────────── */

const money = () => bigint({ mode: "number" });

export const feeItems = pgTable("fee_items", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  termId: uuid().notNull().references(() => terms.id),
  levelId: uuid().references(() => levels.id), // null = all levels
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }), // null = every campus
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
  /** Money paid back to the payer from this payment so far (C-EDU-042). The payment counts for amount - refunded. */
  refunded: money().notNull().default(0),
  createdAt: created(),
});

export const settlements = pgTable("settlements", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  amount: money().notNull(),
  status: settlementStatus().notNull().default("scheduled"),
  scheduledFor: date().notNull(),
  paidAt: ts(),
  /** The EDUCOM System Admin or Master who released the payout from escrow to the school. */
  approvedBy: uuid().references(() => users.id),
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
  ip: text(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.createdAt)]);

/* ───────────── JSON types ───────────── */

export type GradeBand = { grade: string; min: number; points: number; remark: string };
/** A grade scale for some class levels (C-EDU-120), used there instead of the school's own scale and pass mark. */
export type LevelScale = { id: string; name: string; passMark: number; scale: GradeBand[]; levelIds: string[] };

export type SchoolSettings = {
  grading: {
    courseworkWeight: number; // percent, exam = 100 - coursework
    passMark: number;
    scale: GradeBand[];
    /** Grade scales by class level (C-EDU-120). Missing or empty = every marks-based class uses the scale above. */
    scales?: LevelScale[];
    publishing: "admin_approval" | "auto";
    lockAfterSubmit: boolean;
  };
  promotion: {
    minAverage: number;
    maxFailedSubjects: number;
    distinctionAverage: number;
    coreMustPass: boolean;
    mode: "automatic" | "manual";
    /** Carry-over policy (spec 4.x): promote with up to this many failed subjects carried into next year to resit. 0 = off. Core subjects never carry if coreMustPass. */
    carryOverMax?: number;
    /** Classes on the Lower Secondary Curriculum (C-EDU-031): school policy in place of marks. Missing = everyone with scores moves up. */
    lsc?: { rule: "all" | "levels"; minLevel: number; maxBasicSubjects: number; requireProject: boolean };
  };
  /** Lower Secondary Curriculum year-end summary: coursework share in percent (end-of-year assessment = the rest). Missing = 20. */
  lsc?: { courseworkWeight: number };
  /** UNEB continuous assessment (C-EDU-025): which terms count for S3 and S4, and the deadlines from UNEB's circular. */
  uneb?: { termsS3: number[]; termsS4: number[]; deadlines: { label: string; date: string }[] };
  houses: string[];
  receiptPrefix: string;
  /** Printed receipt layout (Settings > Receipts). Missing = defaults in receipt-rules.ts. */
  receipt?: { header: string; footer: string; showBalance: boolean; showLines: boolean };
  settlementDelayDays: number; // working days after clearing
  /** Timetable shape. Assumption: 8 periods of 40 minutes from 08:00, Monday to Friday. */
  timetable?: { periodsPerDay: number; startTime: string; periodMinutes: number };
  attendance?: { alertParentsOnAbsence: boolean; alertOnLate: boolean };
  library?: { loanDays: number; finePerDay: number; fineCap: number };
  /** Prepaid SMS credits. One credit per 160 characters per recipient. */
  smsCredits?: number;
  /** Data protection officer and request deadline (days) for the Uganda Data Protection and Privacy Act. */
  privacy?: { dpoName: string; dpoContact: string; requestDays: number; exportsPerDay?: number; recordsPerHour?: number };
  /** Security & Privacy. Schools can only make these stricter than the platform defaults. */
  /** Lesson recording (C-EDU-125): the school's own switch, on top of EDUCOM's. Missing = off. Who confirmed that parents and teachers were told, and when. */
  recording?: { on: boolean; keepDays: number; confirmedBy?: string; confirmedAt?: string };
  /** Subject practice (C-EDU-118): whether students see the top ten. Missing = shown. */
  practice?: { board: boolean };
  /** AI workspace (C-EDU-091): who at the school may use it and how many questions a day. Missing = off for everyone. */
  ai?: { staff: boolean; students: boolean; parents: boolean; dailyLimit: number };
  /** Linked accounts (C-EDU-131): who may link Google Drive and GitHub. Missing = staff yes, students no. */
  links?: Record<"google" | "github", { staff: boolean; students: boolean }>;
  security?: { mfaRoles: ("institution_admin" | "hod" | "staff")[]; maxSessions: number; filterExtraWords: string[]; filterStrict: boolean };
  /** School colour for emails and PDFs (C-EDU-039). Missing = EDUCOM navy. */
  branding?: { colour: string };
  /** How the school's emails read (C-EDU-039): the name parents see and where their replies go. Missing = school name and email. */
  communication?: { fromName: string; replyTo: string };
  /** Which ways the school takes fees and wallet top-ups (C-EDU-039). Missing = all of them. */
  payments?: { methods: ("mtn_momo" | "airtel_money" | "bank" | "cash")[] };
  /** Withholding tax on payments to suppliers (C-EDU-045). Missing or rate 0 = switched off. Figures come from the school. */
  tax?: { whtRate: number; whtThreshold: number; tin: string };
  /** Promoted listings (C-EDU-074): the price a seller pays to show a listing first, and for how many days. Missing or price 0 = switched off. */
  market?: { promoPrice?: number; promoDays?: number; crossSchool?: boolean };
  /** The school's paid API plan (C-EDU-079) and when it ends; missing or ended = the free plan. */
  api?: { plan: string; until: string };
  /** The setup checklist on the dashboard (C-EDU-070): when an admin hid it. Missing = showing until every step is done. */
  onboarding?: { hiddenAt: string; hiddenBy: string };
};

export type Consents = {
  /** null: nobody answered (C-EDU-133). Records from before then hold yes or no only. */
  enrolment: boolean | null;
  dataPrivacy: boolean | null;
  media: boolean | null;
  crossBorderStorage: boolean | null;
  /** Asked since C-EDU-133; missing on older records means never asked. */
  healthDetails?: boolean | null;
  chatClasses?: boolean | null;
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
  /** Failed subjects the student carries into the next year under the carry-over policy. */
  carried?: string[];
  /** "lsc" when decided by the new-curriculum policy: average is the year level out of 3 and failed counts Basic subjects. */
  model?: "lsc";
  basic?: string[];
  noProject?: boolean;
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

/* ───────────── Batch 2: HR, payroll, transport, hostel, library, inventory, alumni ───────────── */

export type PayLine = { name: string; amount: number };

export const staffProfiles = pgTable("staff_profiles", {
  membershipId: uuid().primaryKey().references(() => memberships.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  staffNo: text().notNull(),
  jobTitle: text().notNull(),
  contractType: text().notNull().default("permanent"), // permanent | contract | part_time | volunteer
  startDate: date().notNull(),
  endDate: date(),
  basicSalary: money().notNull().default(0),
  allowances: jsonb().$type<PayLine[]>().notNull().default([]),
  deductions: jsonb().$type<PayLine[]>().notNull().default([]), // loans, SACCO, advances (PAYE/NSSF are computed)
  payMethod: text().notNull().default("bank"), // bank | mobile_money | cash
  bankName: text(),
  accountNo: text(),
  momoPhone: text(),
  nssfNo: text(),
  tin: text(),
  annualLeaveDays: integer().notNull().default(21),
}, (t) => [uniqueIndex().on(t.schoolId, t.staffNo)]);

export const staffAttendance = pgTable("staff_attendance", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  membershipId: uuid().notNull().references(() => memberships.id, { onDelete: "cascade" }),
  date: date().notNull(),
  status: attendanceStatus().notNull(),
  markedBy: uuid().references(() => users.id),
}, (t) => [uniqueIndex().on(t.membershipId, t.date)]);

export const leaveStatus = pgEnum("leave_status", ["pending", "hod_approved", "approved", "rejected", "cancelled"]);

export const leaveRequests = pgTable("leave_requests", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  membershipId: uuid().notNull().references(() => memberships.id, { onDelete: "cascade" }),
  type: text().notNull(), // annual | sick | maternity | paternity | compassionate | study | unpaid
  startsOn: date().notNull(),
  endsOn: date().notNull(),
  days: integer().notNull(),
  reason: text(),
  status: leaveStatus().notNull().default("pending"),
  hodBy: uuid().references(() => users.id),
  adminBy: uuid().references(() => users.id),
  note: text(),
  createdAt: created(),
});

export const payrollStatus = pgEnum("payroll_status", ["draft", "finance_approved", "approved", "paid"]);

export const payrollRuns = pgTable("payroll_runs", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  month: text().notNull(), // yyyy-mm
  status: payrollStatus().notNull().default("draft"),
  createdBy: uuid().references(() => users.id),
  financeBy: uuid().references(() => users.id),
  adminBy: uuid().references(() => users.id),
  paidAt: ts(),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.schoolId, t.month)]);

export const payslips = pgTable("payslips", {
  id: uuid().primaryKey().defaultRandom(),
  runId: uuid().notNull().references(() => payrollRuns.id, { onDelete: "cascade" }),
  membershipId: uuid().notNull().references(() => memberships.id),
  name: text().notNull(),
  basic: money().notNull(),
  allowances: jsonb().$type<PayLine[]>().notNull(),
  gross: money().notNull(),
  paye: money().notNull(),
  nssfEmployee: money().notNull(),
  nssfEmployer: money().notNull(),
  otherDeductions: jsonb().$type<PayLine[]>().notNull(),
  unpaidLeaveDeduction: money().notNull().default(0),
  net: money().notNull(),
  payMethod: text().notNull(),
  payTo: text(),
}, (t) => [uniqueIndex().on(t.runId, t.membershipId)]);

/* Transport */
export const vehicles = pgTable("vehicles", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  regNo: text().notNull(),
  capacity: integer().notNull(),
  driverName: text().notNull(),
  driverPhone: text().notNull(),
}, (t) => [uniqueIndex().on(t.schoolId, t.regNo)]);

export const routes = pgTable("routes", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  vehicleId: uuid().references(() => vehicles.id, { onDelete: "set null" }),
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }),
  stops: text().array().notNull().default([]),
  termFee: money().notNull().default(0),
});

export const routeAssignments = pgTable("route_assignments", {
  studentId: uuid().primaryKey().references(() => students.id, { onDelete: "cascade" }),
  routeId: uuid().notNull().references(() => routes.id, { onDelete: "cascade" }),
  stop: text().notNull(),
});

export const transportLogs = pgTable("transport_logs", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  routeId: uuid().notNull().references(() => routes.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  event: text().notNull(), // boarded_am | dropped_am | boarded_pm | dropped_pm
  at: ts().notNull().defaultNow(),
  by: uuid().references(() => users.id),
});

/* Hostel */
export const hostels = pgTable("hostels", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  gender: text().notNull(), // female | male | mixed
  wardenName: text(),
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }),
});

export const rooms = pgTable("rooms", {
  id: uuid().primaryKey().defaultRandom(),
  hostelId: uuid().notNull().references(() => hostels.id, { onDelete: "cascade" }),
  name: text().notNull(),
  beds: integer().notNull(),
});

export const bedAllocations = pgTable("bed_allocations", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  roomId: uuid().notNull().references(() => rooms.id, { onDelete: "cascade" }),
  bed: integer().notNull(),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  checkedInAt: ts(),
  checkedOutAt: ts(),
  createdAt: created(),
}, (t) => [index().on(t.roomId)]);

export const hostelIncidents = pgTable("hostel_incidents", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  hostelId: uuid().notNull().references(() => hostels.id, { onDelete: "cascade" }),
  studentId: uuid().references(() => students.id, { onDelete: "set null" }),
  note: text().notNull(),
  by: uuid().references(() => users.id),
  createdAt: created(),
});

/* Library */
export const books = pgTable("books", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  title: text().notNull(),
  author: text().notNull(),
  isbn: text(),
  category: text(),
  copies: integer().notNull().default(1),
  /** Library that holds the copies; null = the school's only or shared library. */
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }),
});

export const loans = pgTable("loans", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  bookId: uuid().notNull().references(() => books.id, { onDelete: "cascade" }),
  borrowerType: text().notNull(), // student | staff
  studentId: uuid().references(() => students.id, { onDelete: "cascade" }),
  membershipId: uuid().references(() => memberships.id, { onDelete: "cascade" }),
  issuedOn: date().notNull(),
  dueOn: date().notNull(),
  returnedOn: date(),
  fine: money().notNull().default(0),
  finePaid: boolean().notNull().default(false),
}, (t) => [index().on(t.bookId)]);

export const reservations = pgTable("reservations", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  bookId: uuid().notNull().references(() => books.id, { onDelete: "cascade" }),
  studentId: uuid().references(() => students.id, { onDelete: "cascade" }),
  membershipId: uuid().references(() => memberships.id, { onDelete: "cascade" }),
  createdAt: created(),
  fulfilledAt: ts(),
});

/* Inventory */
export const suppliers = pgTable("suppliers", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  phone: text(),
  email: text(),
});

export const inventoryItems = pgTable("inventory_items", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  unit: text().notNull().default("pcs"),
  reorderLevel: integer().notNull().default(0),
  supplierId: uuid().references(() => suppliers.id, { onDelete: "set null" }),
  /** Store that keeps the item; null = shared by every campus. */
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }),
});

/** Stock is the sum of movements (like the money ledger, never an editable number). */
export const stockMovements = pgTable("stock_movements", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  itemId: uuid().notNull().references(() => inventoryItems.id, { onDelete: "cascade" }),
  qty: integer().notNull(), // + received, - issued
  kind: text().notNull(), // received | issued | adjustment
  department: text(),
  note: text(),
  by: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.itemId)]);

/* Alumni */
export const alumni = pgTable("alumni", {
  studentId: uuid().primaryKey().references(() => students.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  graduatedYear: text().notNull(),
  email: text(),
  phone: text(),
  occupation: text(),
  contactOk: boolean().notNull().default(true),
  updatedAt: created(),
});

export const transcriptRequests = pgTable("transcript_requests", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  purpose: text().notNull(),
  status: text().notNull().default("requested"), // requested | issued | rejected
  createdAt: created(),
  issuedAt: ts(),
});

/* ───────────── Batch 3: safety and control ───────────── */

/** Level 4 kill switch on one user: strikes 1–5 (warning, restrict, suspend, lock, terminate). schoolId null = platform-wide. */
export const userSanctions = pgTable("user_sanctions", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }),
  level: integer().notNull(),
  features: text().array().notNull().default([]), // level 2: which features are restricted
  reason: text().notNull(),
  expiresAt: ts(),
  by: uuid().references(() => users.id),
  byRank: integer().notNull(), // authority rank of whoever applied it; only the same rank or higher can lift it
  createdAt: created(),
  liftedAt: ts(),
  liftedBy: uuid().references(() => users.id),
}, (t) => [index().on(t.userId)]);

/** Levels 2–3 kill switches: a feature off for one school or the whole platform, or a whole school frozen read-only (feature "*"). */
export const killSwitches = pgTable("kill_switches", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }), // null = platform
  feature: text().notNull(),
  reason: text().notNull(),
  by: uuid().references(() => users.id),
  byRank: integer().notNull(),
  createdAt: created(),
  liftedAt: ts(),
  liftedBy: uuid().references(() => users.id),
  /* Levels 0–1 (decision 8): 0 = whole platform, 1 = one region (a country code), 2 = one school frozen, 3 = one feature. */
  level: integer().notNull().default(3),
  region: text(),
  /** pending until a System Master approves (levels 0–1); levels 2–3 are active at once. */
  status: text().notNull().default("active"), // pending | active | rejected
  approvedBy: uuid().references(() => users.id),
  approvedAt: ts(),
  /** Level 0 is lifted by both System Masters: the first asks, a second confirms. */
  liftRequestedBy: uuid().references(() => users.id),
});

export const customRoles = pgTable("custom_roles", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  description: text(),
  perms: text().array().notNull().default([]),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.schoolId, t.name)]);

export const membershipRoles = pgTable("membership_roles", {
  membershipId: uuid().notNull().references(() => memberships.id, { onDelete: "cascade" }),
  roleId: uuid().notNull().references(() => customRoles.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.membershipId, t.roleId] })]);

export const caseStatus = pgEnum("case_status", ["open", "in_progress", "closed"]);

/** Child Safety Override and "report a concern". Only the school admin and safeguarding leads can open these. */
export const safeguardingCases = pgTable("safeguarding_cases", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().references(() => students.id, { onDelete: "set null" }),
  source: text().notNull(), // staff | report | filter
  category: text().notNull(),
  severity: text().notNull(), // urgent | high | normal
  summary: text().notNull(),
  raisedBy: uuid().references(() => users.id),
  status: caseStatus().notNull().default("open"),
  assignedTo: uuid().references(() => users.id),
  outcome: text(),
  createdAt: created(),
  closedAt: ts(),
}, (t) => [index().on(t.schoolId, t.status)]);

export const safeguardingNotes = pgTable("safeguarding_notes", {
  id: uuid().primaryKey().defaultRandom(),
  caseId: uuid().notNull().references(() => safeguardingCases.id, { onDelete: "cascade" }),
  by: uuid().references(() => users.id),
  note: text().notNull(),
  createdAt: created(),
});

/** Every time the content filter masks or blocks something. */
export const moderationEvents = pgTable("moderation_events", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().references(() => users.id),
  context: text().notNull(), // announcement | chat | feed | listing ...
  action: text().notNull(), // mask | block | flag
  categories: text().array().notNull(),
  excerpt: text().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.createdAt)]);

/* ───────────── Batch 4: learning ───────────── */

export const assignments = pgTable("assignments", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  title: text().notNull(),
  instructions: text().notNull(),
  dueAt: ts().notNull(),
  maxScore: integer().notNull().default(10),
  allowLate: boolean().notNull().default(true),
  /** Marking rubric (C-EDU-015): criteria, each with levels worth points. When set, maxScore is the rubric's top total. */
  rubric: jsonb().$type<{ criteria: { name: string; levels: { label: string; points: number }[] }[] }>(),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.streamId)]);

export const submissions = pgTable("submissions", {
  id: uuid().primaryKey().defaultRandom(),
  assignmentId: uuid().notNull().references(() => assignments.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  body: text().notNull(),
  submittedAt: ts().notNull().defaultNow(),
  late: boolean().notNull().default(false),
  score: integer(),
  feedback: text(),
  /** The level chosen for each rubric criterion, in order, when the assignment has a rubric. */
  rubricPicks: jsonb().$type<number[]>(),
  /** Plagiarism check within the school (C-EDU-056): the closest other answers, with their share of matching wording. */
  similarity: jsonb().$type<{ checkedAt: string; matches: { submissionId: string; studentId: string; assignmentId: string; score: number }[] }>(),
  markedBy: uuid().references(() => users.id),
  markedAt: ts(),
}, (t) => [uniqueIndex().on(t.assignmentId, t.studentId)]);

export const examStatus = pgEnum("exam_status", ["draft", "scheduled", "closed", "released"]);

export const exams = pgTable("exams", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  title: text().notNull(),
  instructions: text(),
  opensAt: ts().notNull(),
  closesAt: ts().notNull(),
  durationMin: integer().notNull(),
  shuffle: boolean().notNull().default(true),
  graceMin: integer().notNull().default(10), // a disconnected student's attempt stays open this long past its deadline
  status: examStatus().notNull().default("draft"),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
});

/** A school's shared bank of questions per subject (C-EDU-068). Teachers copy questions from it into their exams. */
export const questionBankItems = pgTable("question_bank_items", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  levelId: uuid().references(() => levels.id, { onDelete: "set null" }), // null = any class level
  topic: text(),
  kind: text().notNull(), // mcq | short
  prompt: text().notNull(),
  promptKey: text().notNull(), // for keeping one copy of the same question per subject
  options: text().array().notNull().default([]),
  answer: text(), // mcq: index of the right option; short: marking guide
  marks: integer().notNull().default(1),
  timesUsed: integer().notNull().default(0),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.subjectId), uniqueIndex().on(t.schoolId, t.subjectId, t.promptKey)]);

export const examQuestions = pgTable("exam_questions", {
  id: uuid().primaryKey().defaultRandom(),
  examId: uuid().notNull().references(() => exams.id, { onDelete: "cascade" }),
  position: integer().notNull(),
  kind: text().notNull(), // mcq | short
  prompt: text().notNull(),
  options: text().array().notNull().default([]),
  answer: text(), // mcq: index of the right option; short: model answer for the marker
  marks: integer().notNull().default(1),
}, (t) => [index().on(t.examId)]);

/** One per student per exam. Once submitted, answers can never change (a database trigger enforces it). */
export const examAttempts = pgTable("exam_attempts", {
  id: uuid().primaryKey().defaultRandom(),
  examId: uuid().notNull().references(() => exams.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  order: jsonb().$type<string[]>().notNull(), // question order for this student
  answers: jsonb().$type<Record<string, string>>().notNull().default({}),
  startedAt: ts().notNull().defaultNow(),
  extraMin: integer().notNull().default(0),
  savedAt: ts(),
  lastSeenAt: ts(),
  submittedAt: ts(),
  autoSubmitted: boolean().notNull().default(false),
  focusLost: integer().notNull().default(0), // times the student left the exam tab: flagged for review, never ends the exam
  autoScore: integer(),
  manualScores: jsonb().$type<Record<string, number>>().notNull().default({}),
  score: integer(),
}, (t) => [uniqueIndex().on(t.examId, t.studentId)]);

/** Spec 5.9: a recorded outage gives every exam attempt it interrupted the lost minutes back, automatically. */
export const serviceOutages = pgTable("service_outages", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }), // null = the whole platform
  startedAt: ts().notNull(),
  endedAt: ts().notNull(),
  reason: text().notNull(),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
});

/** Which attempts already got minutes back for which outage, so credit is never given twice. */
export const examOutageCredits = pgTable("exam_outage_credits", {
  outageId: uuid().notNull().references(() => serviceOutages.id, { onDelete: "cascade" }),
  attemptId: uuid().notNull().references(() => examAttempts.id, { onDelete: "cascade" }),
  minutes: integer().notNull(),
  reopened: boolean().notNull().default(false),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.outageId, t.attemptId] })]);

export const importRuns = pgTable("import_runs", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  kind: text().notNull(), // students | staff
  rows: integer().notNull(),
  by: uuid().references(() => users.id),
  createdAt: created(),
});

/* ───────────── Batch 5: wallets, marketplace, chat, feed ───────────── */

/** One wallet per person. The balance is never stored: it is the sum of that wallet's ledger entries. */
export const wallets = pgTable("wallets", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }), // school where it was opened (top-ups at that bursar)
  // Parent controls for a child's wallet (decision 17). Set by a linked parent.
  dailyLimit: money(), // most a child may spend per Kampala day
  approveAbove: money(), // purchases above this wait for the parent
  sellingAllowed: boolean().notNull().default(false), // 13–17: parent must allow selling (decision 12)
  frozen: boolean().notNull().default(false),
  frozenReason: text(),
  createdAt: created(),
});

export const walletAccount = pgEnum("wallet_account", ["wallet", "escrow", "topup_clearing", "platform_fees"]);
export const walletCategory = pgEnum("wallet_category", ["topup", "purchase", "escrow_hold", "escrow_release", "refund", "fee", "adjustment"]);

/** Append-only double-entry ledger: each txnId sums to zero (a deferred database trigger checks it), rows can't be edited. */
export const walletEntries = pgTable("wallet_entries", {
  id: uuid().primaryKey().defaultRandom(),
  txnId: uuid().notNull(),
  account: walletAccount().notNull(),
  walletId: uuid().references(() => wallets.id), // set when account = wallet
  amount: money().notNull(), // signed: + into the account, - out of it
  category: walletCategory().notNull(),
  purchaseId: uuid(),
  topupId: uuid(),
  memo: text().notNull(),
  createdBy: uuid().references(() => users.id),
  createdRole: text(),
  createdAt: created(),
}, (t) => [index().on(t.walletId), index().on(t.txnId), index().on(t.purchaseId)]);

export const topupStatus = pgEnum("topup_status", ["pending", "cleared", "failed"]);
export const walletTopups = pgTable("wallet_topups", {
  id: uuid().primaryKey().defaultRandom(),
  walletId: uuid().notNull().references(() => wallets.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  amount: money().notNull(),
  method: paymentMethod().notNull(),
  phone: text(),
  providerRef: text().unique(),
  status: topupStatus().notNull().default("pending"),
  requestedBy: uuid().references(() => users.id),
  clearedBy: uuid().references(() => users.id),
  clearedAt: ts(),
  createdAt: created(),
});

export const listingStatus = pgEnum("listing_status", ["pending_review", "live", "sold_out", "removed", "rejected"]);
export const listings = pgTable("listings", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  sellerId: uuid().notNull().references(() => users.id),
  title: text().notNull(),
  description: text().notNull(),
  category: text().notNull(), // books | uniform | stationery | tutoring | other
  price: money().notNull(),
  quantity: integer().notNull().default(1),
  status: listingStatus().notNull().default("pending_review"),
  sellerIsMinor: boolean().notNull().default(false),
  ageRating: text().notNull().default("all"), // C-EDU-056
  /** physical | digital (C-EDU-073). A digital item is text the buyer can read once their payment goes through. */
  kind: text().notNull().default("physical"),
  /** The digital item itself. Shown only to the seller, marketplace managers and buyers who paid. */
  digitalContent: text(),
  /** Shown first in the marketplace until this time, paid for by the seller (C-EDU-074). */
  promotedUntil: timestamp({ withTimezone: true }),
  /** Offered to buyers in other EDUCOM schools that have joined (C-EDU-076). Digital items by adults only. */
  crossSchool: boolean().notNull().default(false),
  reviewedBy: uuid().references(() => users.id),
  reviewNote: text(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status)]);

export const purchaseState = pgEnum("purchase_state", [
  "PENDING", "AUTHORISED", "CAPTURED", "DELIVERY_CONFIRMED", "SETTLED",
  "DISPUTED", "DISPUTE_RESOLVED_BUYER", "DISPUTE_RESOLVED_SELLER", "REFUND_INITIATED", "REFUNDED", "CANCELLED", "VOIDED",
]);
export const purchases = pgTable("purchases", {
  id: uuid().primaryKey().defaultRandom(),
  /** The seller's school, which runs the order, disputes and appeals. */
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  /** Set when the buyer is in another school (C-EDU-076). */
  buyerSchoolId: uuid().references(() => schools.id, { onDelete: "set null" }),
  listingId: uuid().notNull().references(() => listings.id),
  buyerId: uuid().notNull().references(() => users.id),
  sellerId: uuid().notNull().references(() => users.id),
  amount: money().notNull(),
  fee: money().notNull(),
  state: purchaseState().notNull().default("PENDING"),
  handedOverAt: ts(), // seller says the item was handed over; auto-confirms 48 h later unless disputed
  disputeReason: text(),
  disputedAt: ts(),
  sellerResponse: text(),
  respondedAt: ts(),
  resolution: text(),
  /** The school's decision on a dispute (C-EDU-075). Money moves once the appeal window passes or the appeal is decided. */
  decidedAt: ts(),
  decidedBy: uuid().references(() => users.id),
  appealReason: text(),
  appealedAt: ts(),
  appealedBy: uuid().references(() => users.id),
  /** upheld | overturned, decided by a different manager. */
  appealOutcome: text(),
  appealDecidedBy: uuid().references(() => users.id),
  appealNote: text(),
  createdAt: created(),
}, (t) => [index().on(t.buyerId), index().on(t.sellerId)]);

/** A seller's library plan (C-EDU-077): pay monthly to read every digital item they sell. seatPrice set = groups (a department or the whole school) may subscribe. */
export const creatorPlans = pgTable("creator_plans", {
  sellerId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  monthlyPrice: money().notNull(),
  seatPrice: money(),
  active: boolean().notNull().default(true),
  createdAt: created(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.sellerId, t.schoolId] })]);

/** One paid month of a library: for the payer alone, the payer's department, or the whole school. Never renews by itself. */
export const librarySubs = pgTable("library_subs", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  creatorId: uuid().notNull().references(() => users.id),
  payerId: uuid().notNull().references(() => users.id),
  /** person | department | school */
  scope: text().notNull(),
  /** The department name for a department subscription. */
  department: text(),
  seats: integer().notNull().default(1),
  amount: money().notNull(),
  fee: money().notNull(),
  startsAt: timestamp({ withTimezone: true }).notNull(),
  endsAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.creatorId, t.endsAt)]);

/** Courses (C-EDU-078): lessons a creator writes, opened all at once (self_paced), one every few days after joining (drip), or on a shared timetable from a start date (cohort). */
export const courses = pgTable("courses", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  creatorId: uuid().notNull().references(() => users.id),
  title: text().notNull(),
  description: text().notNull(),
  /** Whole shillings; 0 = free. */
  price: money().notNull().default(0),
  /** self_paced | drip | cohort */
  mode: text().notNull().default("self_paced"),
  dripDays: integer().notNull().default(7),
  cohortStart: timestamp({ withTimezone: true }),
  ageRating: text().notNull().default("all"),
  /** draft | live | closed */
  status: text().notNull().default("draft"),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status)]);

export const courseLessons = pgTable("course_lessons", {
  id: uuid().primaryKey().defaultRandom(),
  courseId: uuid().notNull().references(() => courses.id, { onDelete: "cascade" }),
  position: integer().notNull(),
  title: text().notNull(),
  body: text().notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.courseId, t.position)]);

export const courseEnrolments = pgTable("course_enrolments", {
  id: uuid().primaryKey().defaultRandom(),
  courseId: uuid().notNull().references(() => courses.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  /** Who paid: the learner, their parent, or the school's market manager for a class. */
  paidBy: uuid().notNull().references(() => users.id),
  amount: money().notNull().default(0),
  fee: money().notNull().default(0),
  enrolledAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  /** Set once, when the last lesson is marked done (C-EDU-114). A lesson added later doesn't take it back. */
  completedAt: ts(),
  certificateNo: text().unique(),
}, (t) => [uniqueIndex().on(t.courseId, t.userId)]);

/** Lessons a learner has marked as done (C-EDU-114). */
export const courseLessonsDone = pgTable("course_lessons_done", {
  enrolmentId: uuid().notNull().references(() => courseEnrolments.id, { onDelete: "cascade" }),
  lessonId: uuid().notNull().references(() => courseLessons.id, { onDelete: "cascade" }),
  doneAt: ts().notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.enrolmentId, t.lessonId] })]);

/** Every state change, in order. Nothing changes without a row here. */
export const purchaseEvents = pgTable("purchase_events", {
  id: uuid().primaryKey().defaultRandom(),
  purchaseId: uuid().notNull().references(() => purchases.id, { onDelete: "cascade" }),
  from: purchaseState(),
  to: purchaseState().notNull(),
  by: uuid().references(() => users.id),
  note: text(),
  createdAt: created(),
}, (t) => [index().on(t.purchaseId)]);

export const conversations = pgTable("conversations", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  kind: text().notNull(), // direct | class
  title: text(),
  streamId: uuid().references(() => streams.id, { onDelete: "cascade" }),
  directKey: text().unique(), // "<userA>:<userB>" sorted, so one direct chat per pair per school
  involvesMinor: boolean().notNull().default(false),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
  /** Current encryption key version (encrypted chat, D-EDU-029). Null = older chat, stored with server-side encryption only. */
  keyVersion: integer(),
});

export const conversationMembers = pgTable("conversation_members", {
  conversationId: uuid().notNull().references(() => conversations.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  canPost: boolean().notNull().default(true),
  lastReadAt: ts(),
  /** Set for a few seconds while the member is typing (C-EDU-058). */
  typingUntil: ts(),
}, (t) => [primaryKey({ columns: [t.conversationId, t.userId] }), index().on(t.userId)]);

/** Message bodies are encrypted at rest (AES-256-GCM). Not end-to-end: the server reads them to filter and for safeguarding. */
export const messages = pgTable("messages", {
  id: uuid().primaryKey().defaultRandom(),
  conversationId: uuid().notNull().references(() => conversations.id, { onDelete: "cascade" }),
  senderId: uuid().notNull().references(() => users.id),
  body: text().notNull(),
  hiddenAt: ts(),
  createdAt: created(),
  /** Set for encrypted-chat messages: body is the browser's ciphertext JSON under this conversation key version. Null = older message sealed on the server. */
  keyVersion: integer(),
}, (t) => [index().on(t.conversationId, t.createdAt)]);

/* Encrypted chat with logged safeguarding access (D-EDU-029). The server stores only public keys, locked or wrapped keys and ciphertext. */
export const chatIdentities = pgTable("chat_identities", {
  userId: uuid().primaryKey().references(() => users.id, { onDelete: "cascade" }),
  publicKey: text().notNull(),
  fingerprint: text().notNull(),
  /** The private key locked with the person's chat passcode (crypto.ts Locked). */
  lockedPrivate: jsonb().$type<{ v: 1; salt: string; iv: string; ct: string }>().notNull(),
  createdAt: created(),
});

/** One wrapped copy of a conversation key: to a member (recipient = user id) or to the school's safeguarding key (recipient null). */
export const conversationKeys = pgTable("conversation_keys", {
  id: uuid().primaryKey().defaultRandom(),
  conversationId: uuid().notNull().references(() => conversations.id, { onDelete: "cascade" }),
  version: integer().notNull(),
  userId: uuid().references(() => users.id, { onDelete: "cascade" }),
  /** Fingerprint of the public key it was wrapped to, so a reset key gets a fresh copy. */
  fingerprint: text().notNull(),
  wrap: jsonb().$type<{ v: 1; epk: string; iv: string; ct: string }>().notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("conversation_keys_member").on(t.conversationId, t.version, t.userId), uniqueIndex("conversation_keys_safeguarding").on(t.conversationId, t.version).where(sql`${t.userId} is null`)]);

/** A school's safeguarding key pair. The private key is never stored open: only wrapped to holders (below) and to the platform key. */
export const safeguardingKeys = pgTable("safeguarding_keys", {
  schoolId: uuid().primaryKey().references(() => schools.id, { onDelete: "cascade" }),
  publicKey: text().notNull(),
  fingerprint: text().notNull(),
  platformFingerprint: text().notNull(),
  platformWrap: jsonb().$type<{ v: 1; epk: string; iv: string; ct: string }>().notNull(),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
});

/** Who holds a copy of a safeguarding key (school leads) or the platform key (System Masters): the key wrapped to their identity. */
export const chatKeyHolders = pgTable("chat_key_holders", {
  id: uuid().primaryKey().defaultRandom(),
  scope: text().notNull(), // school id, or "platform"
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  identityFingerprint: text().notNull(),
  wrap: jsonb().$type<{ v: 1; epk: string; iv: string; ct: string }>().notNull(),
  addedBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.scope, t.userId)]);

/** EDUCOM's platform recovery key (one row). Used only inside an approved support sign-in. */
export const platformChatKey = pgTable("platform_chat_key", {
  id: text().primaryKey(), // "platform"
  publicKey: text().notNull(),
  fingerprint: text().notNull(),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
});

export const chatAccessStatus = pgEnum("chat_access_status", ["pending", "approved", "rejected", "ended"]);

/** A request to open a chat outside its members: an open safeguarding case, a written reason, a second approver and a time limit. */
export const chatAccessRequests = pgTable("chat_access_requests", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  conversationId: uuid().notNull().references(() => conversations.id, { onDelete: "cascade" }),
  caseId: uuid().notNull().references(() => safeguardingCases.id, { onDelete: "cascade" }),
  requestedBy: uuid().notNull().references(() => users.id),
  reason: text().notNull(),
  minutes: integer().notNull(),
  status: chatAccessStatus().notNull().default("pending"),
  decidedBy: uuid().references(() => users.id),
  decidedAt: ts(),
  /** Access runs from approval until this time. */
  endsAt: ts(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status)]);

/** Every message shown outside its members: through a safeguarding request or a support sign-in. */
export const chatAccessLog = pgTable("chat_access_log", {
  id: uuid().primaryKey().defaultRandom(),
  messageId: uuid().notNull().references(() => messages.id, { onDelete: "cascade" }),
  conversationId: uuid().notNull().references(() => conversations.id, { onDelete: "cascade" }),
  requestId: uuid().references(() => chatAccessRequests.id, { onDelete: "cascade" }),
  impersonationId: uuid().references(() => impersonations.id, { onDelete: "cascade" }),
  openedBy: uuid().notNull().references(() => users.id),
  openedAt: created(),
}, (t) => [index().on(t.conversationId)]);

export const posts = pgTable("posts", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  authorId: uuid().notNull().references(() => users.id),
  body: text().notNull(),
  hiddenAt: ts(),
  hiddenBy: uuid().references(() => users.id),
  hideReason: text(),
  /** Who may see it (C-EDU-056): all | 13 | 16 | 18. Checked on the server against the student's age. */
  ageRating: text().notNull().default("all"),
  /** A share of another post (C-EDU-071). Always points at the original, never at another share. */
  sharedPostId: uuid().references((): AnyPgColumn => posts.id, { onDelete: "set null" }),
  /** Hashtags in the body, lower case, for trending topics (C-EDU-071). */
  tags: text().array().notNull().default([]),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.createdAt), index().on(t.sharedPostId), index("posts_tags_gin").using("gin", t.tags)]);

/** Who follows whom in one school (C-EDU-071). Only the follower sees it: there is no followers list and nobody is told. */
export const follows = pgTable("follows", {
  followerId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  followeeId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.followerId, t.followeeId, t.schoolId] })]);

/** An author's appeal against their hidden post, comment or listing (C-EDU-056). One per item. */
export const moderationAppeals = pgTable("moderation_appeals", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  kind: text().notNull(), // post | comment | listing
  targetId: uuid().notNull(),
  authorId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text().notNull(),
  /** open | upheld | restored */
  status: text().notNull().default("open"),
  decidedBy: uuid().references(() => users.id),
  decidedAt: ts(),
  note: text(),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.kind, t.targetId), index().on(t.schoolId, t.status)]);

export const comments = pgTable("comments", {
  id: uuid().primaryKey().defaultRandom(),
  postId: uuid().notNull().references(() => posts.id, { onDelete: "cascade" }),
  authorId: uuid().notNull().references(() => users.id),
  body: text().notNull(),
  hiddenAt: ts(),
  createdAt: created(),
}, (t) => [index().on(t.postId)]);

export const reactions = pgTable("reactions", {
  postId: uuid().notNull().references(() => posts.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.postId, t.userId] })]);

export const contentReports = pgTable("content_reports", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  kind: text().notNull(), // post | comment | listing | message
  targetId: uuid().notNull(),
  reporterId: uuid().notNull().references(() => users.id),
  reason: text().notNull(),
  resolvedAt: ts(),
  resolvedBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.kind, t.targetId, t.reporterId)]);

/* ───────────── Professional network for staff (C-EDU-072) ───────────── */

/** A staff member's professional profile, shared across EDUCOM schools. Not listed until they choose. No contact details. */
export const proProfiles = pgTable("pro_profiles", {
  userId: uuid().primaryKey().references(() => users.id, { onDelete: "cascade" }),
  headline: text().notNull().default(""),
  about: text().notNull().default(""),
  skills: text().array().notNull().default([]),
  yearsTeaching: integer(),
  openToMentor: boolean().notNull().default(false),
  listed: boolean().notNull().default(false),
  createdAt: created(),
  updatedAt: ts().notNull().defaultNow(),
});

/** A connection between two staff members. One row per pair, whoever asked first. */
export const proConnections = pgTable("pro_connections", {
  id: uuid().primaryKey().defaultRandom(),
  requesterId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  addresseeId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  note: text().notNull().default(""),
  /** pending | accepted | declined */
  status: text().notNull().default("pending"),
  createdAt: created(),
  decidedAt: ts(),
}, (t) => [
  uniqueIndex("pro_connections_pair").on(sql`least(${t.requesterId}, ${t.addresseeId})`, sql`greatest(${t.requesterId}, ${t.addresseeId})`),
  index().on(t.addresseeId, t.status),
  check("pro_connections_not_self", sql`${t.requesterId} <> ${t.addresseeId}`),
]);

/* ───────────── Voting (polls and elections) ───────────── */

/** Who may vote: everyone in the school, or one group. */
export const pollAudience = pgEnum("poll_audience", ["everyone", "staff", "students", "parents"]);

export const polls = pgTable("polls", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  kind: text().notNull().default("poll"), // poll | election
  title: text().notNull(),
  description: text().notNull().default(""),
  audience: pollAudience().notNull().default("everyone"),
  opensAt: ts().notNull(),
  closesAt: ts().notNull(),
  /** Secret ballot: the vote row never holds the voter, only poll_voters records that they voted. */
  anonymous: boolean().notNull().default(true),
  /** live = voters see running totals; after_close = nobody sees totals until it closes. */
  showResults: text().notNull().default("after_close"),
  cancelledAt: ts(),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.closesAt)]);

export const pollOptions = pgTable("poll_options", {
  id: uuid().primaryKey().defaultRandom(),
  pollId: uuid().notNull().references(() => polls.id, { onDelete: "cascade" }),
  label: text().notNull(),
  detail: text().notNull().default(""), // a candidate's short statement
  sortOrder: integer().notNull().default(0),
}, (t) => [index().on(t.pollId)]);

/** One ballot. No timestamp, so ballots can't be matched to poll_voters by time. */
export const pollVotes = pgTable("poll_votes", {
  id: uuid().primaryKey().defaultRandom(),
  pollId: uuid().notNull().references(() => polls.id, { onDelete: "cascade" }),
  optionId: uuid().notNull().references(() => pollOptions.id, { onDelete: "cascade" }),
  voterId: uuid().references(() => users.id), // null on a secret ballot
}, (t) => [index().on(t.pollId)]);

/** Who has voted. The primary key makes it one vote per person per poll. */
export const pollVoters = pgTable("poll_voters", {
  pollId: uuid().notNull().references(() => polls.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  votedAt: created(),
}, (t) => [primaryKey({ columns: [t.pollId, t.userId] })]);

/* ───────────── Shared screens (C-EDU-123) ───────────── */

/** A view-only board for a class or a hall: a code opens it on a screen until its end date. Not an account: it has no user,
    no role and no session, so it can reach nothing but its own page. Only the code's hash is kept. */
export const sharedScreens = pgTable("shared_screens", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  /** The class whose timetable and notices it shows. Blank = the whole school. */
  streamId: uuid().references(() => streams.id, { onDelete: "set null" }),
  /** voting | timetable | announcements | events */
  boards: text().array().notNull(),
  /** Polls picked by hand. Empty = every poll open to everyone or to students. */
  pollIds: uuid().array().notNull().default([]),
  codeHash: text().notNull().unique(),
  codeHint: text().notNull(),
  expiresAt: ts().notNull(),
  maxDevices: integer().notNull().default(5),
  revokedAt: ts(),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index().on(t.schoolId)]);

/** One browser showing a shared screen, known by a random token in a cookie that only /screen receives. */
export const sharedScreenDevices = pgTable("shared_screen_devices", {
  id: uuid().primaryKey().defaultRandom(),
  screenId: uuid().notNull().references(() => sharedScreens.id, { onDelete: "cascade" }),
  tokenHash: text().notNull().unique(),
  name: text().notNull().default(""),
  lastSeenAt: created(),
  createdAt: created(),
}, (t) => [index().on(t.screenId)]);

/** The totals a shared screen shows for a secret ballot that is still open. They move only when enough new ballots are in,
    so nobody watching can tell how the last person to vote voted. */
export const pollScreenTallies = pgTable("poll_screen_tallies", {
  pollId: uuid().primaryKey().references(() => polls.id, { onDelete: "cascade" }),
  total: integer().notNull(),
  counts: jsonb().$type<Record<string, number>>().notNull(),
  updatedAt: created(),
});

/* ───────────── Support sign-in (impersonation), decision 18 ───────────── */

export const impersonationStatus = pgEnum("impersonation_status", ["pending", "approved", "rejected", "cancelled", "active", "ended", "expired"]);

/**
 * One request to sign in as another user. Two people approve it (the requester and a second System Admin or
 * System Master, at least one of them a System Master), it carries a written reason and a time limit, can be used
 * once, and every step is written to the audit log. The user is told afterwards unless a legal hold or
 * child-safety case is recorded as the reason not to.
 */
export const impersonations = pgTable("impersonations", {
  id: uuid().primaryKey().defaultRandom(),
  requestedBy: uuid().notNull().references(() => users.id),
  targetUserId: uuid().notNull().references(() => users.id),
  schoolId: uuid().notNull().references(() => schools.id),
  reason: text().notNull(),
  minutes: integer().notNull(),
  /** Set when the user must not be told: the legal hold or safeguarding case reference. */
  silentReason: text(),
  status: impersonationStatus().notNull().default("pending"),
  decidedBy: uuid().references(() => users.id),
  decidedAt: ts(),
  decisionNote: text(),
  createdAt: created(),
  /** Pending or approved requests that aren't used by then lapse. */
  validUntil: ts().notNull(),
  startedAt: ts(),
  endsAt: ts(),
  endedAt: ts(),
  endedBy: uuid().references(() => users.id),
  endReason: text(), // stopped | time_up | ended_by_admin
  userNotifiedAt: ts(),
}, (t) => [
  index().on(t.status), index().on(t.targetUserId),
  // The database refuses one person approving their own request, signing in as themselves, or an over-long session.
  check("impersonation_two_people", sql`${t.decidedBy} IS NULL OR ${t.decidedBy} <> ${t.requestedBy}`),
  check("impersonation_not_self", sql`${t.targetUserId} <> ${t.requestedBy}`),
  check("impersonation_minutes", sql`${t.minutes} BETWEEN 5 AND 60`),
]);

/* ---------- Notifications and sign-in prompts (2026-12-14) ---------- */

/** What a person sees in the bell (website) and the Notifications screen (apps). Newest first; kept 90 days. */
export const notifications = pgTable("notifications", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  /** sign_in_prompt | new_sign_in | security | system */
  kind: text().notNull(),
  title: text().notNull(),
  body: text().notNull().default(""),
  /** A website page to open, if any. */
  href: text(),
  promptId: uuid(),
  readAt: ts(),
  createdAt: created(),
}, (t) => [index().on(t.userId, t.createdAt)]);

/**
 * "Is it you trying to sign in?" A sign-in that has passed the password asks the person's other signed-in
 * devices to confirm, instead of typing an authenticator code. Bound to that browser's two-step cookie
 * (challenge = sha256 of Better Auth's verification identifier), with number matching, for 2 minutes.
 */
/** The penalty ladder for a whole school (C-EDU-055): 1 warning, 2 restrict features, 3 read-only, 4 suspended (only school admins sign in), 5 terminated (admins can only export). */
export const schoolPenalties = pgTable("school_penalties", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  level: integer().notNull(),
  features: text().array().notNull().default([]),
  reason: text().notNull(),
  expiresAt: ts(),
  by: uuid().references(() => users.id),
  createdAt: created(),
  liftedAt: ts(),
  liftedBy: uuid().references(() => users.id),
}, (t) => [index().on(t.schoolId)]);

/** Legal holds (C-EDU-055): while one stands, the person's or school's records can't be erased or recovered away. */
export const legalHolds = pgTable("legal_holds", {
  id: uuid().primaryKey().defaultRandom(),
  /** user | student | school */
  scope: text().notNull(),
  targetId: uuid().notNull(),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }),
  reason: text().notNull(),
  caseRef: text(),
  placedBy: uuid().notNull().references(() => users.id),
  createdAt: created(),
  releasedAt: ts(),
  releasedBy: uuid().references(() => users.id),
}, (t) => [index().on(t.targetId)]);

/** Erasure of a student's personal data (C-EDU-055): hidden at once, wiped after 30 days unless recovered with two people's approval. */
export const erasures = pgTable("erasures", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  reason: text().notNull(),
  requestId: uuid().references(() => dataRequests.id, { onDelete: "set null" }),
  /** scheduled | recovery_requested | recovered | erased | held */
  status: text().notNull().default("scheduled"),
  requestedBy: uuid().notNull().references(() => users.id),
  eraseAfter: ts().notNull(),
  recoveryRequestedBy: uuid().references(() => users.id),
  recoveryReason: text(),
  recoveredBy: uuid().references(() => users.id),
  /** What erasure changed straight away, so a recovery can put it back: the student's status and the enrolments it closed. */
  before: jsonb().$type<{ status: string; enrolmentIds: string[]; userDeleted: boolean }>().notNull(),
  doneAt: ts(),
  createdAt: created(),
}, (t) => [index().on(t.status, t.eraseAfter)]);

/** Network ranges refused at sign-in (C-EDU-054): added by EDUCOM staff, or automatically after many failures from one address. */
export const ipBlocks = pgTable("ip_blocks", {
  id: uuid().primaryKey().defaultRandom(),
  cidr: text().notNull(),
  reason: text().notNull(),
  auto: boolean().notNull().default(false),
  expiresAt: ts(),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
  liftedAt: ts(),
  liftedBy: uuid().references(() => users.id),
}, (t) => [index().on(t.cidr)]);

/** Browsers and phones a person has signed in from (C-EDU-054). Only a hash of the device's cookie is kept. */
export const userDevices = pgTable("user_devices", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  deviceHash: text().notNull(),
  name: text(),
  country: text(),
  city: text(),
  firstSeenAt: created(),
  lastSeenAt: ts().notNull().defaultNow(),
}, (t) => [uniqueIndex().on(t.userId, t.deviceHash)]);

/** QR sign-in (C-EDU-053): a computer shows a QR code; a phone already signed in to EDUCOM scans it and approves. */
export const qrSignIns = pgTable("qr_sign_ins", {
  id: uuid().primaryKey().defaultRandom(),
  /** SHA-256 of the secret kept in the computer's cookie. Only that browser can turn an approval into a session. */
  tokenHash: text().notNull().unique(),
  /** pending | approved | denied | used | expired */
  status: text().notNull().default("pending"),
  /** The person who approved on their phone. */
  userId: uuid().references(() => users.id, { onDelete: "cascade" }),
  number: integer().notNull(),
  choices: jsonb().$type<number[]>().notNull(),
  device: text(),
  ip: text(),
  createdAt: created(),
  expiresAt: ts().notNull(),
  decidedAt: ts(),
  decidedSessionId: text(),
}, (t) => [index().on(t.createdAt)]);

export const signInPrompts = pgTable("sign_in_prompts", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  challenge: text().notNull(),
  /** Shown on the screen that is signing in; the person taps the same number on their other device. */
  number: integer().notNull(),
  choices: jsonb().$type<number[]>().notNull(),
  /** pending | approved | denied | used | expired */
  status: text().notNull().default("pending"),
  device: text(),
  ip: text(),
  createdAt: created(),
  expiresAt: ts().notNull(),
  decidedAt: ts(),
  decidedSessionId: text(),
}, (t) => [index().on(t.userId, t.createdAt), index().on(t.challenge)]);

/* ───────────── Online classes (live lessons over Cloudflare Realtime) ───────────── */

export const onlineClassStatus = pgEnum("online_class_status", ["scheduled", "live", "ended", "cancelled"]);

/**
 * A live lesson run by a teacher, for one or more streams (online_class_streams) or the whole school.
 * Video goes through Cloudflare Realtime; everything else is ours.
 */
export const onlineClasses = pgTable("online_classes", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  /** streams: the streams in online_class_streams. school: every student and staff member of the school. staff: a staff meeting (staff only). */
  audience: text().$type<"streams" | "school" | "staff">().notNull().default("streams"),
  /** No longer used (see online_class_streams); kept for lessons made before audiences. */
  streamId: uuid().references(() => streams.id, { onDelete: "cascade" }),
  /** Empty for an assembly or meeting with no subject. */
  subjectId: uuid().references(() => subjects.id, { onDelete: "cascade" }),
  /** The teacher who runs it (users.id). */
  hostId: uuid().notNull().references(() => users.id),
  title: text().notNull(),
  agenda: text().notNull().default(""),
  startsAt: ts().notNull(),
  minutes: integer().notNull().default(40),
  status: onlineClassStatus().notNull().default("scheduled"),
  startedAt: ts(),
  endedAt: ts(),
  /** Students may switch their own microphone on without being given the floor. Off by default. */
  openMic: boolean().notNull().default(false),
  /** Chat on or off during the lesson. */
  chatOn: boolean().notNull().default(true),
  /** People wait until a host lets them in (C-EDU-060). */
  waitingRoom: boolean().notNull().default(false),
  /** Breakout rooms while they are open: how many and their names. Null when closed. */
  breakouts: jsonb().$type<{ names: string[]; openedAt: string } | null>(),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.startsAt), index().on(t.streamId, t.startsAt)]);

/** The streams a lesson is for. */
export const onlineClassStreams = pgTable("online_class_streams", {
  classId: uuid().notNull().references(() => onlineClasses.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.classId, t.streamId] }), index().on(t.streamId)]);

/**
 * Who joined, for how long, and their live media state. One row per person per lesson; secondsIn grows with
 * each heartbeat while they are in the room, so it doubles as attendance.
 */
export const onlineClassParticipants = pgTable("online_class_participants", {
  classId: uuid().notNull().references(() => onlineClasses.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  /** host | student | observer (HODs and admins who drop in) */
  role: text().notNull(),
  studentId: uuid().references(() => students.id, { onDelete: "set null" }),
  /** The person's Cloudflare Realtime session for this visit. */
  rtcSessionId: text(),
  /** Tracks this person publishes now: { name, kind: "audio" | "video" | "screen" }. */
  tracks: jsonb().$type<{ name: string; kind: "audio" | "video" | "screen" }[]>().notNull().default([]),
  handUpAt: ts(),
  /** The teacher has given this student the floor (their microphone may be on). */
  canSpeak: boolean().notNull().default(false),
  /** The teacher removed them from this lesson. */
  removedAt: ts(),
  /** Waiting to be let in (waiting room on). */
  waiting: boolean().notNull().default(false),
  /** Breakout room number (1, 2, …) while breakout rooms are open; null is the main room. For a host, the room they are visiting. */
  room: integer(),
  firstJoinedAt: ts().notNull().defaultNow(),
  lastSeenAt: ts().notNull().defaultNow(),
  leftAt: ts(),
  secondsIn: integer().notNull().default(0),
  /**
   * How this person's connection is doing, as their device last reported it (every few seconds): what they
   * receive (kbps), packet loss %, round trip ms, whether the teacher's sound / camera / screen are reaching
   * them, data used so far (MB) and their data setting. Shown to the teacher; not kept after the lesson matters.
   */
  health: jsonb().$type<LessonHealth>(),
}, (t) => [primaryKey({ columns: [t.classId, t.userId] })]);

export type LessonHealth = { kbps: number; loss: number; rtt: number | null; sound: boolean; video: boolean; screen: boolean; mb: number; mode: string; mic?: number };

export const onlineClassMessages = pgTable("online_class_messages", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  classId: uuid().notNull().references(() => onlineClasses.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id),
  body: text().notNull(),
  hiddenAt: ts(),
  /** Null: the main room. A number: that breakout room. 0: a host's message to every room. */
  room: integer(),
  createdAt: created(),
}, (t) => [index().on(t.classId, t.id)]);

/** Whiteboard pen strokes, in 0..1 board coordinates, drawn by the teacher. A "clear" is a stroke with kind clear; undo and redo are rows too, replayed in order. */
export const onlineClassStrokes = pgTable("online_class_strokes", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  classId: uuid().notNull().references(() => onlineClasses.id, { onDelete: "cascade" }),
  data: jsonb().$type<{
    kind: "pen" | "clear" | "undo" | "redo" | "shape" | "edit" | "delete"; color?: string; width?: number; points?: number[];
    oid?: string; shape?: "line" | "arrow" | "rect" | "ellipse" | "triangle" | "graph" | "text"; box?: [number, number, number, number];
    graph?: { x: [number, number]; y: [number, number]; fns: string[]; pts: number[] }; z?: number; text?: string;
  }>().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.classId, t.id)]);

/* ---------- School events calendar (C-EDU-014) ---------- */

/** A school event: sports day, visiting day, meeting, exam week. Repeats weekly or monthly when set. */
export const schoolEvents = pgTable("school_events", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  /** Blank = every campus. */
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }),
  title: text().notNull(),
  details: text().notNull().default(""),
  location: text().notNull().default(""),
  startsAt: ts().notNull(),
  endsAt: ts(),
  allDay: boolean().notNull().default(false),
  /** all | staff | parents | students | stream, as for announcements. */
  audience: text().notNull().default("all"),
  streamId: uuid().references(() => streams.id, { onDelete: "cascade" }),
  repeat: text().$type<"none" | "weekly" | "monthly">().notNull().default("none"),
  repeatUntil: date({ mode: "string" }),
  /** Whether people are asked if they will come. */
  askRsvp: boolean().notNull().default(false),
  cancelledAt: ts(),
  createdBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.startsAt)]);

/** Who said they will come. One answer per person per event (a repeating event shares one answer). */
export const eventRsvps = pgTable("event_rsvps", {
  eventId: uuid().notNull().references(() => schoolEvents.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  response: text().$type<"yes" | "maybe" | "no">().notNull(),
  updatedAt: created(),
}, (t) => [primaryKey({ columns: [t.eventId, t.userId] })]);

/** Reminders already sent, so the daily job sends one per event day. */
export const eventReminders = pgTable("event_reminders", {
  eventId: uuid().notNull().references(() => schoolEvents.id, { onDelete: "cascade" }),
  day: date({ mode: "string" }).notNull(),
  sentAt: created(),
}, (t) => [primaryKey({ columns: [t.eventId, t.day] })]);

/* ---------- Parent consent changes (C-EDU-029, Data Protection and Privacy Act 2019) ---------- */

/** Every change to a student's consents, who made it and how: the record the school shows the regulator. */
export const consentChanges = pgTable("consent_changes", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  /** A ConsentField (lib/consent-rules.ts). */
  field: text().notNull(),
  /** The value asked for. */
  value: boolean().notNull(),
  /** set: changed straight away; request: filed with the school as a data protection request. */
  outcome: text().$type<"set" | "request">().notNull(),
  requestId: uuid().references(() => dataRequests.id, { onDelete: "set null" }),
  changedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  changedByName: text().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.studentId, t.createdAt)]);

/** Every set of consent answers, never changed afterwards (C-EDU-133): what the school wrote down, and what a parent chose in their own account,
 *  with who, when, and the version of the summary they were shown. The proof of consent. */
export const consentRecords = pgTable("consent_records", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  /** school: written down by staff or an import. parent: chosen by the parent or guardian, signed in. */
  source: text().$type<"school" | "parent">().notNull(),
  /** enrolment | add_user | import | office | portal | api */
  via: text().notNull(),
  answers: jsonb().$type<Record<string, boolean>>().notNull(),
  /** The parent or guardian who answered, as staff wrote it or as their account names them. */
  givenBy: text().notNull(),
  relationship: text(),
  noticeVersion: text().notNull(),
  language: text(),
  recordedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  recordedByName: text().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.studentId, t.createdAt)]);

/* ---------- Parent change requests and permission slips (C-EDU-038) ---------- */

export const requestStatus = pgEnum("parent_request_status", ["pending", "approved", "rejected"]);

/** What a parent asked to change. Medical values are kept sealed, as on the student record. */
export type ProfileChanges = {
  guardian?: { name?: string; phone?: string; email?: string; occupation?: string };
  student?: { phone?: string };
  health?: Record<string, string>;
};

/** A parent's request to correct their own contact details or their child's details; the school approves it before it changes anything. */
export const profileChangeRequests = pgTable("profile_change_requests", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  guardianId: uuid().notNull().references(() => guardians.id, { onDelete: "cascade" }),
  changes: jsonb().$type<ProfileChanges>().notNull(),
  note: text(),
  status: requestStatus().notNull().default("pending"),
  requestedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  requestedByName: text().notNull(),
  decidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  decidedAt: ts(),
  reason: text(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status)]);

/** A permission slip staff send to the parents of a class or the whole school, such as for a trip. */
export const permissionSlips = pgTable("permission_slips", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  title: text().notNull(),
  details: text().notNull(),
  /** Blank = every learner in the school. */
  streamId: uuid().references(() => streams.id, { onDelete: "cascade" }),
  yearId: uuid().notNull().references(() => academicYears.id),
  eventId: uuid().references(() => schoolEvents.id, { onDelete: "set null" }),
  cost: text(),
  dueOn: date({ mode: "string" }).notNull(),
  closedAt: ts(),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.dueOn)]);

/** A parent's answer for one child. The latest answer counts; it can change until the slip's due day. */
export const slipAnswers = pgTable("slip_answers", {
  slipId: uuid().notNull().references(() => permissionSlips.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  answer: text().$type<"yes" | "no">().notNull(),
  /** The parent types their own full name to sign. */
  signedName: text().notNull(),
  note: text(),
  answeredBy: uuid().references(() => users.id, { onDelete: "set null" }),
  answeredAt: created(),
}, (t) => [primaryKey({ columns: [t.slipId, t.studentId] })]);

/* ---------- School expenses (C-EDU-041) ---------- */

/** Money the school spent, recorded by the bursar for finance reports. Never deleted: a mistake is voided with a reason. */
export const expenses = pgTable("expenses", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  campusId: uuid().references(() => campuses.id, { onDelete: "set null" }),
  spentOn: date({ mode: "string" }).notNull(),
  category: text().notNull(),
  description: text().notNull(),
  amount: money().notNull(),
  paidTo: text().notNull(),
  method: paymentMethod().notNull(),
  reference: text(),
  /** Withholding tax (C-EDU-045): amount stays the supplier's full bill; whtAmount is kept back and owed to URA. 0 = none. */
  whtRate: numeric({ precision: 5, scale: 2 }).notNull().default("0"),
  whtAmount: money().notNull().default(0),
  whtExempt: boolean().notNull().default(false),
  recordedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  voidedAt: ts(),
  voidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  voidReason: text(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.spentOn)]);

/* ---------- Refunds (C-EDU-042) ---------- */

export const refundStatus = pgEnum("refund_status", ["requested", "approved", "paid", "rejected"]);

/** Money paid back from a cleared fee payment. Asked for by one person and approved by another before it is paid. */
export const refunds = pgTable("refunds", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  paymentId: uuid().notNull().references(() => payments.id),
  amount: money().notNull(),
  reason: text().notNull(),
  payoutMethod: paymentMethod().notNull(),
  status: refundStatus().notNull().default("requested"),
  requestedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  decidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  decidedAt: ts(),
  rejectReason: text(),
  paidBy: uuid().references(() => users.id, { onDelete: "set null" }),
  paidAt: ts(),
  payoutRef: text(),
  /** Whether the money came out of EDUCOM escrow (payment not yet paid to the school) or from the school's own account. */
  fromEscrow: boolean(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.status), index().on(t.paymentId)]);

/* ---------- Billing cycles (C-EDU-043) ---------- */

/** A term invoice split into monthly parts for learners whose family pays monthly. No rows = one payment by the invoice's due date. */
export const invoiceInstalments = pgTable("invoice_instalments", {
  id: uuid().primaryKey().defaultRandom(),
  invoiceId: uuid().notNull().references(() => invoices.id, { onDelete: "cascade" }),
  seq: integer().notNull(),
  dueOn: date({ mode: "string" }).notNull(),
  amount: money().notNull(),
}, (t) => [uniqueIndex().on(t.invoiceId, t.seq)]);

/* ───────────── Integrations (C-EDU-057) ───────────── */

/** Outside services EDUCOM has checked and approved. Schools can only connect approved ones; suspending one cuts every school off at once. */
export const providers = pgTable("providers", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  website: text().notNull(),
  contactEmail: text().notNull(),
  description: text().notNull(),
  /** API scopes the provider may ask schools for. */
  scopes: text().array().notNull(),
  /** approved | suspended */
  status: text().notNull().default("approved"),
  statusReason: text(),
  approvedBy: uuid().notNull().references(() => users.id),
  createdAt: created(),
  updatedAt: created(),
});

/** A school's opt-in to an approved provider, with the scopes the school chose and the key it handed over. */
export const providerLinks = pgTable("provider_links", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  providerId: uuid().notNull().references(() => providers.id, { onDelete: "cascade" }),
  scopes: text().array().notNull(),
  apiKeyId: text().notNull(),
  connectedBy: uuid().notNull().references(() => users.id),
  createdAt: created(),
  revokedAt: ts(),
  revokedBy: uuid().references(() => users.id),
}, (t) => [index().on(t.schoolId), index().on(t.providerId)]);

/** HTTPS addresses a school asked EDUCOM to tell when something happens. */
export const webhookEndpoints = pgTable("webhook_endpoints", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  /** Set when the endpoint belongs to a connected provider: it stops when the provider is suspended or disconnected. */
  providerId: uuid().references(() => providers.id, { onDelete: "cascade" }),
  url: text().notNull(),
  events: text().array().notNull(),
  /** Signing secret, sealed. */
  secret: text().notNull(),
  enabled: boolean().notNull().default(true),
  failures: integer().notNull().default(0),
  disabledReason: text(),
  createdBy: uuid().notNull().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.schoolId)]);

export const webhookDeliveries = pgTable("webhook_deliveries", {
  id: uuid().primaryKey().defaultRandom(),
  endpointId: uuid().notNull().references(() => webhookEndpoints.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  event: text().notNull(),
  payload: jsonb().$type<Record<string, unknown>>().notNull(),
  /** pending | delivered | failed */
  status: text().notNull().default("pending"),
  attempts: integer().notNull().default(0),
  nextAttemptAt: ts().notNull().defaultNow(),
  lastStatus: integer(),
  lastError: text(),
  createdAt: created(),
  deliveredAt: ts(),
}, (t) => [index().on(t.status, t.nextAttemptAt), index().on(t.endpointId, t.createdAt)]);

/** Requests from government bodies for data (C-EDU-057): recorded, checked by a second EDUCOM staff member, and shown to the school unless a court order forbids it. */
export const governmentRequests = pgTable("government_requests", {
  id: uuid().primaryKey().defaultRandom(),
  agency: text().notNull(),
  officer: text().notNull(),
  officerEmail: text().notNull(),
  reference: text().notNull(),
  legalBasis: text().notNull(),
  /** statistics (counts only, no names) | records (one school's student list) */
  kind: text().notNull(),
  schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }),
  /** For records: which fields, from GOV_FIELDS. */
  fields: text().array().notNull().default(sql`'{}'::text[]`),
  /** False only when a court order forbids telling the school; then gagReason says which order. */
  tellSchool: boolean().notNull().default(true),
  gagReason: text(),
  /** received | approved | refused | released */
  status: text().notNull().default("received"),
  receivedBy: uuid().notNull().references(() => users.id),
  decidedBy: uuid().references(() => users.id),
  decidedAt: ts(),
  decisionNote: text(),
  releasedAt: ts(),
  releasedBy: uuid().references(() => users.id),
  createdAt: created(),
}, (t) => [index().on(t.schoolId), index().on(t.status)]);

/* ───────────── Chat presence and push notifications (C-EDU-058) ───────────── */

/** Who is online, and whether they share it and read receipts. One row per person, so the users table isn't rewritten every minute. */
export const userPresence = pgTable("user_presence", {
  userId: uuid().primaryKey().references(() => users.id, { onDelete: "cascade" }),
  lastSeenAt: ts().notNull().defaultNow(),
  showOnline: boolean().notNull().default(true),
  readReceipts: boolean().notNull().default(true),
});

/** Browsers that asked for push notifications. The endpoint belongs to the browser's push service. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  endpoint: text().notNull().unique(),
  p256dh: text().notNull(),
  auth: text().notNull(),
  device: text(),
  createdAt: created(),
  lastUsedAt: ts(),
}, (t) => [index().on(t.userId)]);

/* ───────────── To-dos, QR registers and the location check (C-EDU-059) ───────────── */

/** A personal to-do. It can sit on a lesson (shows in the timetable), on an event, or on a day (shows in the calendar). */
export const todos = pgTable("todos", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text().notNull(),
  notes: text().notNull().default(""),
  dueOn: date({ mode: "string" }),
  slotId: uuid().references(() => timetableSlots.id, { onDelete: "set null" }),
  eventId: uuid().references(() => schoolEvents.id, { onDelete: "set null" }),
  doneAt: ts(),
  createdAt: created(),
}, (t) => [index().on(t.userId, t.schoolId)]);

/** A register taken by QR code: the teacher shows a code that changes every few seconds and students scan it. */
export const attendanceSessions = pgTable("attendance_sessions", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  date: date({ mode: "string" }).notNull(),
  openedBy: uuid().notNull().references(() => users.id),
  openedAt: created(),
  closesAt: ts().notNull(),
  lateAfter: ts().notNull(),
  /** Signs the changing codes. Never shown. */
  secret: text().notNull(),
  /** Where the teacher stood when the location check is on. */
  lat: doublePrecision(),
  lng: doublePrecision(),
  radiusM: integer(),
  closedAt: ts(),
}, (t) => [index().on(t.streamId, t.date)]);

/** Each student's scan: present, late, or refused for being too far away (which marks nothing). */
export const attendanceCheckins = pgTable("attendance_checkins", {
  sessionId: uuid().notNull().references(() => attendanceSessions.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  status: text().$type<"present" | "late" | "outside">().notNull(),
  distanceM: integer(),
  accuracyM: integer(),
  at: created(),
}, (t) => [primaryKey({ columns: [t.sessionId, t.studentId] })]);

/* Learning lab games (C-EDU-081): live class quizzes a teacher hosts from the question bank, and solo practice.
   Questions are copied in when the game is made, so a later bank edit doesn't change a game. Answers stay on the server. */
export type GameQuestion = { prompt: string; options: string[]; answer: number; bankItemId: string };
export const gameSessions = pgTable("game_sessions", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  hostId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  mode: text().$type<"live" | "practice">().notNull(),
  title: text().notNull(),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  streamId: uuid().references(() => streams.id, { onDelete: "set null" }), // live: only this class may join; null = any student
  code: text(), // live games: six digits to join, cleared when the game ends
  status: text().$type<"lobby" | "question" | "reveal" | "finished">().notNull(),
  questions: jsonb().$type<GameQuestion[]>().notNull(),
  current: integer().notNull().default(0),
  seconds: integer().notNull().default(20),
  questionAt: timestamp({ withTimezone: true }),
  createdAt: created(),
  finishedAt: timestamp({ withTimezone: true }),
}, (t) => [index().on(t.schoolId, t.createdAt), uniqueIndex("game_sessions_open_code").on(t.code).where(sql`${t.code} is not null`)]);

export const gamePlayers = pgTable("game_players", {
  id: uuid().primaryKey().defaultRandom(),
  sessionId: uuid().notNull().references(() => gameSessions.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  score: integer().notNull().default(0),
  joinedAt: created(),
}, (t) => [uniqueIndex().on(t.sessionId, t.userId)]);

export const gameAnswers = pgTable("game_answers", {
  sessionId: uuid().notNull().references(() => gameSessions.id, { onDelete: "cascade" }),
  playerId: uuid().notNull().references(() => gamePlayers.id, { onDelete: "cascade" }),
  index: integer().notNull(),
  choice: integer().notNull(),
  correct: boolean().notNull(),
  ms: integer().notNull(),
  points: integer().notNull(),
  at: created(),
}, (t) => [primaryKey({ columns: [t.playerId, t.index] }), index().on(t.sessionId, t.index)]);

/* Science simulation activities (C-EDU-082): a teacher sets a simulation, its starting settings and a question for a
   class; each student answers once in words (they can change it until the due date) and the teacher can reply. */
export const simActivities = pgTable("sim_activities", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
  subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
  simKey: text().notNull(),
  params: jsonb().$type<Record<string, number>>().notNull(),
  instructions: text().notNull(),
  dueOn: date(),
  closed: boolean().notNull().default(false),
  createdBy: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.streamId)]);

export const simResponses = pgTable("sim_responses", {
  activityId: uuid().notNull().references(() => simActivities.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  params: jsonb().$type<Record<string, number>>().notNull(),
  answer: text().notNull(),
  feedback: text(),
  submittedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.activityId, t.userId] })]);

/* Office suite (C-EDU-084): documents, spreadsheets and slides (and later code and designs) stored as JSON.
   version counts saves, so a save made from an older copy is refused instead of overwriting someone else's work. */
export const workspaceFiles = pgTable("workspace_files", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  ownerId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text().notNull(),
  title: text().notNull(),
  content: jsonb().notNull(),
  version: integer().notNull().default(1),
  trashed: boolean().notNull().default(false),
  createdAt: created(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
}, (t) => [index().on(t.schoolId, t.ownerId)]);

export const workspaceShares = pgTable("workspace_shares", {
  id: uuid().primaryKey().defaultRandom(),
  fileId: uuid().notNull().references(() => workspaceFiles.id, { onDelete: "cascade" }),
  userId: uuid().references(() => users.id, { onDelete: "cascade" }),
  streamId: uuid().references(() => streams.id, { onDelete: "cascade" }),
  role: text().$type<"view" | "edit">().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.fileId), uniqueIndex("workspace_shares_user").on(t.fileId, t.userId).where(sql`${t.userId} is not null`), uniqueIndex("workspace_shares_stream").on(t.fileId, t.streamId).where(sql`${t.streamId} is not null`)]);

export const workspaceVersions = pgTable("workspace_versions", {
  id: uuid().primaryKey().defaultRandom(),
  fileId: uuid().notNull().references(() => workspaceFiles.id, { onDelete: "cascade" }),
  version: integer().notNull(),
  title: text().notNull(),
  content: jsonb().notNull(),
  savedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  savedAt: created(),
}, (t) => [index().on(t.fileId, t.version)]);

/* Linked accounts (C-EDU-131): a person's own Google Drive or GitHub, linked for one school. tokens is sealed (AES-256-GCM). */
export const externalAccounts = pgTable("external_accounts", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text().$type<"google" | "github">().notNull(),
  accountName: text().notNull(),
  tokens: text().notNull(),
  accessUntil: timestamp({ withTimezone: true }),
  status: text().$type<"ok" | "ended">().notNull().default("ok"),
  createdAt: created(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("external_accounts_person").on(t.userId, t.schoolId, t.provider), index().on(t.schoolId)]);

/* Where an Office file was saved outside EDUCOM, so the next save updates the same copy and never someone else's changes. */
export const externalFiles = pgTable("external_files", {
  id: uuid().primaryKey().defaultRandom(),
  fileId: uuid().notNull().references(() => workspaceFiles.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text().$type<"google" | "github">().notNull(),
  format: text().notNull(),
  /** Google: the Drive file's id. GitHub: owner/repository/path. */
  externalId: text().notNull(),
  name: text().notNull(),
  url: text().notNull(),
  /** Google's head revision or GitHub's blob sha after our last save. */
  revision: text().notNull().default(""),
  fileVersion: integer().notNull(),
  savedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("external_files_copy").on(t.fileId, t.userId, t.provider, t.externalId), index().on(t.userId)]);

/* School website pages builder (C-EDU-086). Pages are blocks kept as JSON (no uploads); a school can point its own domain here. */
export const sitePages = pgTable("site_pages", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  slug: text().notNull(),
  title: text().notNull(),
  blocks: jsonb().notNull(),
  published: boolean().notNull().default(false),
  inMenu: boolean().notNull().default(true),
  sort: integer().notNull().default(0),
  version: integer().notNull().default(1),
  createdAt: created(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
}, (t) => [uniqueIndex().on(t.schoolId, t.slug)]);

export const siteDomains = pgTable("site_domains", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  domain: text().notNull().unique(),
  token: text().notNull(),
  // pending: waiting for the school's DNS records; verified: the TXT record matched; connected: EDUCOM's host serves it.
  status: text().notNull().default("pending"),
  lastCheckAt: timestamp({ withTimezone: true }),
  lastResult: text(),
  verifiedAt: timestamp({ withTimezone: true }),
  connectedAt: timestamp({ withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.schoolId)]);

/* School mail inside EDUCOM (C-EDU-089). Bodies are sealed at rest like chat. A draft has no sent_at. */
export const mailMessages = pgTable("mail_messages", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  senderId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  threadId: uuid(), // the first message of the conversation; null on the first message itself
  replyToId: uuid(),
  subject: text().notNull(),
  body: text().notNull(), // sealed
  draftTo: jsonb().$type<{ to: string[]; cc: string[] }>(), // a draft's chosen people
  sentAt: timestamp({ withTimezone: true }),
  senderFolder: text().notNull().default("sent"), // sent | trash
  senderGone: boolean().notNull().default(false), // emptied from the sender's bin
  createdAt: created(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.schoolId, t.senderId, t.sentAt), index().on(t.threadId)]);

export const mailRecipients = pgTable("mail_recipients", {
  id: uuid().primaryKey().defaultRandom(),
  messageId: uuid().notNull().references(() => mailMessages.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text().notNull(), // to | cc
  folder: text().notNull().default("inbox"), // inbox | archive | trash
  gone: boolean().notNull().default(false), // emptied from the bin
  readAt: timestamp({ withTimezone: true }),
}, (t) => [uniqueIndex().on(t.messageId, t.userId), index().on(t.userId, t.folder)]);

/* Video lessons from links (C-EDU-090). Videos stay on YouTube, Vimeo or the teacher's own https file host; nothing is uploaded. */
/** EDUCOM's own video library (C-EDU-124): kept by EDUCOM staff, open to every school's teachers once published. Links only, no uploads. */
export const libraryVideos = pgTable("library_videos", {
  id: uuid().primaryKey().defaultRandom(),
  title: text().notNull(),
  description: text().notNull().default(""),
  provider: text().notNull(), // youtube | vimeo | file
  ref: text().notNull(),
  subject: text().notNull(),
  /** Class levels as schools name them, for example S1 or P7. */
  levels: text().array().notNull().default([]),
  topic: text().notNull().default(""),
  /** Who made it, as shown to teachers. */
  credit: text().notNull(),
  /** Why EDUCOM may use it. Seen by EDUCOM staff only. */
  rights: text().notNull(),
  published: boolean().notNull().default(false),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex().on(t.provider, t.ref), index().on(t.published, t.subject)]);

export const videoLessons = pgTable("video_lessons", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  ownerId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text().notNull(),
  description: text().notNull().default(""),
  provider: text().notNull(), // youtube | vimeo | file
  ref: text().notNull(),
  subjectId: uuid().references(() => subjects.id, { onDelete: "set null" }),
  wholeSchool: boolean().notNull().default(false),
  archived: boolean().notNull().default(false),
  /** Set when it came from EDUCOM's library. It then plays the library's link, and stops when EDUCOM takes that down. */
  libraryVideoId: uuid().references(() => libraryVideos.id, { onDelete: "restrict" }),
  createdAt: created(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.schoolId, t.createdAt), index().on(t.libraryVideoId)]);

export const videoLessonClasses = pgTable("video_lesson_classes", {
  videoId: uuid().notNull().references(() => videoLessons.id, { onDelete: "cascade" }),
  streamId: uuid().notNull().references(() => streams.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.videoId, t.streamId] })]);

export const videoViews = pgTable("video_views", {
  videoId: uuid().notNull().references(() => videoLessons.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  progress: integer().notNull().default(0),
  startedAt: created(),
  lastAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  watchedAt: timestamp({ withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.videoId, t.userId] })]);

/* AI workspace (C-EDU-091). Conversations belong to one person; message text is sealed at rest. */
export const aiConversations = pgTable("ai_conversations", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  mode: text().notNull(), // assistant | writing | tutor
  title: text().notNull(),
  createdAt: created(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId, t.updatedAt)]);

export const aiMessages = pgTable("ai_messages", {
  id: uuid().primaryKey().defaultRandom(),
  conversationId: uuid().notNull().references(() => aiConversations.id, { onDelete: "cascade" }),
  role: text().notNull(), // user | assistant
  body: text().notNull(),
  model: text(),
  inputTokens: integer(),
  outputTokens: integer(),
  createdAt: created(),
}, (t) => [index().on(t.conversationId, t.createdAt)]);

/* Attendance from biometric devices (C-EDU-092). Fingerprints stay on the device; EDUCOM keeps only who, when and which way. */
export const attendanceDevices = pgTable("attendance_devices", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  location: text().notNull().default(""),
  audience: text().notNull().default("both"), // students | staff | both
  lateAfter: text().notNull().default("08:00"), // HH:MM Kampala time
  tokenHash: text().notNull().unique(),
  tokenHint: text().notNull(),
  active: boolean().notNull().default(true),
  lastSeenAt: timestamp({ withTimezone: true }),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index().on(t.schoolId)]);

export const devicePunches = pgTable("device_punches", {
  id: uuid().primaryKey().defaultRandom(),
  deviceId: uuid().notNull().references(() => attendanceDevices.id, { onDelete: "cascade" }),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  code: text().notNull(),
  at: timestamp({ withTimezone: true }).notNull(),
  direction: text().notNull(),
  studentId: uuid().references(() => students.id, { onDelete: "set null" }),
  membershipId: uuid().references(() => memberships.id, { onDelete: "set null" }),
  outcome: text().notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.deviceId, t.code, t.at), index().on(t.schoolId, t.createdAt)]);

/** NOT USED since C-EDU-118: EDUCOM doesn't teach coding (D-EDU-172). Empty, and kept only so that no data is ever dropped unasked. */
export const practiceChallenges = pgTable("practice_challenges", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  title: text().notNull(),
  language: text().$type<"python" | "javascript">().notNull(),
  difficulty: text().$type<"easy" | "medium" | "hard">().notNull(),
  prompt: text().notNull(),
  functionName: text().notNull().default(""), // empty = a whole Python program
  starterCode: text().notNull().default(""),
  /** Expected answers of hidden checks never leave the server. */
  cases: jsonb().$type<{ args: unknown[]; expected: unknown; hidden?: boolean }[]>().notNull(),
  explanation: text().notNull().default(""),
  live: boolean().notNull().default(true),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index().on(t.schoolId)]);

/* Subject practice (C-EDU-118): every answer a student gives practising on their own. "key" is the question bank item's id, kept as
   text so that points stay when a teacher removes the question. "code" is always empty (it dates from C-EDU-112). */
export const practiceAttempts = pgTable("practice_attempts", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  key: text().notNull(),
  correct: boolean().notNull(),
  code: text().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.userId, t.key), index().on(t.userId, t.createdAt), index().on(t.schoolId, t.key)]);

/** The first right answer to each question, with its points. One row per person and question, so points count once. */
export const practiceSolves = pgTable("practice_solves", {
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  key: text().notNull(),
  points: integer().notNull(),
  solvedAt: ts().notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.schoolId, t.key] }), index().on(t.schoolId, t.solvedAt)]);

/* Competitions (C-EDU-113): contests outside or inside the school, with stages, and the team of learners in each. */
export const competitions = pgTable("competitions", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  name: text().notNull(),
  /** What sort of contest (C-EDU-119). Only a label and a starting point; every kind works the same way. */
  kind: text().$type<"sports" | "debate" | "arts" | "science" | "quiz" | "other">().notNull().default("other"),
  organiser: text().notNull().default(""),
  details: text().notNull().default(""),
  stages: jsonb().$type<{ name: string; startsOn: string; endsOn: string }[]>().notNull(),
  categories: text().array().notNull().default([]),
  /** Per learner, in the school's currency. Only a note: no money moves here. */
  fee: integer().notNull().default(0),
  closedAt: ts(),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index().on(t.schoolId)]);

/** One learner's place in a competition. A learner is in it once, in one category. */
export const competitionEntries = pgTable("competition_entries", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  competitionId: uuid().notNull().references(() => competitions.id, { onDelete: "cascade" }),
  studentId: uuid().notNull().references(() => students.id, { onDelete: "cascade" }),
  category: text().notNull().default(""),
  stage: integer().notNull().default(0), // the stage reached, counted from 0
  status: text().$type<"in" | "out" | "withdrawn">().notNull().default("in"),
  result: text().notNull().default(""),
  feeReceivedAt: ts(),
  feeReceivedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  addedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.competitionId, t.studentId), index().on(t.studentId), index().on(t.schoolId)]);

/* Questions and feedback (C-EDU-115): a student asks a teacher of their class, or asks for a session; anyone at the school
   sends feedback to its admins. toUserId is empty for feedback. */
export const helpRequests = pgTable("help_requests", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  kind: text().$type<"question" | "session" | "feedback">().notNull(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  toUserId: uuid().references(() => users.id, { onDelete: "cascade" }),
  subjectId: uuid().references(() => subjects.id, { onDelete: "set null" }),
  title: text().notNull(),
  /** open: waits for an answer. answered: waits for the one who asked. closed: done. */
  status: text().$type<"open" | "answered" | "closed">().notNull().default("open"),
  sessionAt: ts(),
  sessionPlace: text().notNull().default(""),
  updatedAt: ts().notNull().defaultNow(),
  createdAt: created(),
}, (t) => [index().on(t.schoolId, t.updatedAt), index().on(t.userId), index().on(t.toUserId)]);

export const helpMessages = pgTable("help_messages", {
  id: uuid().primaryKey().defaultRandom(),
  requestId: uuid().notNull().references(() => helpRequests.id, { onDelete: "cascade" }),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text().notNull(),
  createdAt: created(),
}, (t) => [index().on(t.requestId, t.createdAt), index().on(t.userId, t.createdAt)]);

/**
 * Recordings of online classes (C-EDU-125). Built and switched off: nothing is written here until EDUCOM switches
 * recording on for the platform, gives it private storage, and a school switches it on for itself (lesson-recordings.ts).
 * Only what the recording teacher sends is kept (their camera, screen, whiteboard and microphone), never a learner's.
 */
export const lessonRecordings = pgTable("lesson_recordings", {
  id: uuid().primaryKey().defaultRandom(),
  schoolId: uuid().notNull().references(() => schools.id, { onDelete: "cascade" }),
  classId: uuid().notNull().references(() => onlineClasses.id, { onDelete: "cascade" }),
  /** The teacher who pressed Record; the only person whose camera, screen and voice are in it. */
  recordedBy: uuid().notNull().references(() => users.id),
  mime: text().$type<"video/webm" | "video/mp4">().notNull(),
  startedAt: created(),
  lastPartAt: created(),
  /** Set when the teacher stops, the lesson ends, or the daily job finds it left open. */
  endedAt: ts(),
  /** The recording's files are deleted by the daily job after this. */
  deleteAfter: ts().notNull(),
  /** The files are gone; the row stays so the school can see that there was one and who deleted it. */
  deletedAt: ts(),
  deletedBy: uuid().references(() => users.id),
}, (t) => [index().on(t.classId), index().on(t.deleteAfter)]);

/** The pieces a recording is stored in, a few seconds each, in order. */
export const lessonRecordingParts = pgTable("lesson_recording_parts", {
  recordingId: uuid().notNull().references(() => lessonRecordings.id, { onDelete: "cascade" }),
  seq: integer().notNull(),
  bytes: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.recordingId, t.seq] })]);
