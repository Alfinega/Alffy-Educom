import { z } from "zod";

const req = (label: string) => z.string().trim().min(1, `${label} is required`);
const opt = z.string().trim().optional().transform((v) => (v ? v : undefined));
/** An HTML checkbox: "on" when ticked, missing when not. */
const checkbox = z.union([z.string(), z.boolean()]).optional().transform((v) => v === true || v === "on" || v === "true");
const ugPhone = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+?256|0)7\d{8}$/, "Use a Ugandan mobile number, e.g. 0772 123456 or +256772123456"))
  .transform((v) => v.replace(/^0/, "+256").replace(/^256/, "+256"));

export const loginSchema = z.object({
  email: z.email("Enter a valid email").transform((v) => v.toLowerCase()),
  password: z.string().min(1, "Password is required"),
});

/* Admissions: the 5-step application form (Student Info, Academic, Guardian, Documents, Notes). */
export const applicationSchema = z.object({
  student: z.object({
    firstName: req("First name"),
    lastName: req("Last name"),
    gender: z.enum(["female", "male"]),
    dateOfBirth: z.iso.date("Date of birth is required"),
    nationality: req("Nationality"),
  }),
  academic: z.object({ levelId: z.uuid("Choose the class applied for"), previousSchool: opt, lastResults: opt }),
  guardian: z.object({ name: req("Guardian name"), relationship: req("Relationship"), phone: ugPhone, email: opt }),
  documents: z.object({ birthCertificate: z.boolean(), reportCard: z.boolean(), photo: z.boolean() }),
  notes: z.object({ notes: opt }),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;

export const applicationStatusSchema = z.object({
  id: z.uuid(),
  status: z.enum(["applied", "under_review", "docs_missing", "interview_set", "interview_done", "payment_pending", "rejected"]),
  interviewAt: z.string().optional(),
  decisionNote: opt,
});

/* Enrolment wizard (6 steps). */
export const guardianSchema = z.object({
  name: req("Guardian name"),
  relationship: req("Relationship"),
  occupation: opt,
  phone: ugPhone,
  email: z.union([z.email(), z.literal("")]).optional(),
  isPrimaryFeePayer: z.boolean(),
});

/** true, false, or null when nobody has answered. */
const consentAnswer = z.boolean().nullish().transform((v) => v ?? null);

export const enrolmentSchema = z.object({
  applicationId: z.uuid().optional(),
  basic: z.object({
    firstName: req("First name"),
    lastName: req("Last name"),
    otherNames: opt,
    gender: z.enum(["female", "male"]),
    dateOfBirth: z.iso.date("Date of birth is required"),
    nationality: req("Nationality"),
    nationalId: opt,
    phone: opt,
  }),
  admission: z.object({
    admittedOn: z.iso.date(),
    streamId: z.uuid("Choose a class and stream"),
    house: opt,
    studentType: z.enum(["day", "boarding"]),
    previousSchool: opt,
    transferReason: opt,
    // Students who were at the school before EDUCOM (C-EDU-052): keep their admission number, when and where they joined.
    admissionNo: z.string().trim().max(40, "Keep the admission number under 40 characters").optional(),
    joinedOn: z.union([z.iso.date(), z.literal("")]).optional(),
    entryClass: z.string().trim().max(40).optional(),
  }),
  guardians: z
    .array(guardianSchema)
    .min(1, "Add at least one parent or guardian")
    .refine((g) => g.filter((x) => x.isPrimaryFeePayer).length === 1, "Mark exactly one guardian as the primary fee payer"),
  health: z.object({
    bloodGroup: opt, allergies: opt, conditions: opt, doctorContact: opt, lastClass: opt, lastAverage: opt,
    // C-EDU-052: the rest of the medical record and the results before this school.
    medicines: opt, immunisations: opt, disability: opt, specialNeeds: opt, clinic: opt,
    pleIndex: opt, pleYear: opt, pleAggregate: opt, pleDivision: opt, uceIndex: opt, uceYear: opt, uceResult: opt, combination: opt,
  }),
  logistics: z.object({
    transport: z.enum(["none", "school_bus", "private"]),
    feePlan: z.enum(["standard", "sibling", "staff_child"]),
    scholarshipPct: z.coerce.number().min(0).max(100),
    paymentFrequency: z.enum(["termly", "monthly", "annually"]),
  }),
  // C-EDU-133: null means nobody answered. That warns the school and never counts as a yes; a no to the first two stops the enrolment.
  consent: z.object({
    enrolment: consentAnswer.refine((v) => v !== false, "The parent said no to enrolment, so this student can't be enrolled"),
    dataPrivacy: consentAnswer.refine((v) => v !== false, "The parent said no to the school keeping records, so this student can't be enrolled in EDUCOM"),
    media: consentAnswer,
    crossBorderStorage: consentAnswer,
    healthDetails: consentAnswer,
    chatClasses: consentAnswer,
    givenBy: z.string().trim().max(120, "Keep the name under 120 characters").default(""),
  }).refine((v) => !!v.givenBy || Object.values(v).every((x) => typeof x !== "boolean"), { path: ["givenBy"], message: "Write the name of the parent or guardian who answered" }),
});
export type EnrolmentInput = z.infer<typeof enrolmentSchema>;

/* Grading */
const score = z.union([z.literal(""), z.coerce.number().min(0, "Scores are 0–100").max(100, "Scores are 0–100")]);
const testMarks = z.record(z.uuid(), z.union([z.literal(""), z.coerce.number().min(0, "A mark can't be below 0").max(1000)])).optional();
export const scoresSchema = z.object({
  termId: z.uuid(),
  streamId: z.uuid(),
  subjectId: z.uuid(),
  // On a sheet with tests (C-EDU-122) coursework comes from the tests, so the form sends those instead.
  rows: z.array(z.object({ studentId: z.uuid(), coursework: score.optional(), exam: score, tests: testMarks })),
  /** The tests the page was showing, so marks never land in a sheet that changed meanwhile. */
  sheetTests: z.string().max(1000).optional(),
  intent: z.enum(["save", "submit"]),
});

export const correctionSchema = z.object({
  assessmentId: z.uuid(),
  coursework: score.optional(),
  exam: score,
  tests: testMarks,
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters"),
});

/* Fees */
export const feeItemSchema = z.object({
  termId: z.uuid(),
  levelId: z.union([z.uuid(), z.literal("")]),
  studentType: z.enum(["", "day", "boarding"]),
  name: req("Name"),
  amount: z.coerce.number().int().positive("Amount must be above zero"),
});

export const paymentSchema = z
  .object({
    invoiceId: z.uuid(),
    amount: z.coerce.number().int().positive("Amount must be above zero"),
    method: z.enum(["mtn_momo", "airtel_money", "card", "bank", "cash"]),
    payerPhone: z.string().trim().optional(),
    providerRef: opt,
  })
  .superRefine((v, ctx) => {
    if ((v.method === "mtn_momo" || v.method === "airtel_money") && !ugPhone.safeParse(v.payerPhone ?? "").success)
      ctx.addIssue({ code: "custom", path: ["payerPhone"], message: "A Ugandan mobile number is needed for mobile money" });
  });

/** Provider callback body (MTN MoMo / Airtel Money adapters normalise to this). */
export const paymentCallbackSchema = z.object({
  providerRef: z.string().min(3),
  status: z.enum(["SUCCESSFUL", "FAILED"]),
  amount: z.number().int().positive(),
});

/* Settings */
export const settingsSchema = z.object({
  name: req("School name"),
  motto: opt,
  address: opt,
  phone: opt,
  email: opt,
  courseworkWeight: z.coerce.number().int().min(0).max(100),
  passMark: z.coerce.number().min(0).max(100),
  publishing: z.enum(["admin_approval", "auto"]),
  lockAfterSubmit: checkbox,
  minAverage: z.coerce.number().min(0).max(100),
  maxFailedSubjects: z.coerce.number().int().min(0),
  distinctionAverage: z.coerce.number().min(0).max(100),
  coreMustPass: checkbox,
  carryOverMax: z.coerce.number().int().min(0).max(5).default(0),
  promotionMode: z.enum(["automatic", "manual"]),
  houses: z.string().transform((v) => v.split(",").map((x) => x.trim()).filter(Boolean)),
  scale: z
    .string()
    .transform((v, ctx) => {
      try {
        const rows = v.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
          const [grade, min, points, ...remark] = l.split(",").map((x) => x.trim());
          const r = { grade, min: Number(min), points: Number(points), remark: remark.join(", ") };
          if (!grade || Number.isNaN(r.min) || Number.isNaN(r.points)) throw new Error(l);
          return r;
        });
        if (!rows.some((r) => r.min === 0)) throw new Error("A band must start at 0");
        return rows;
      } catch (e) {
        ctx.addIssue({ code: "custom", message: `Grade scale line not understood: ${(e as Error).message}` });
        return z.NEVER;
      }
    }),
});

export const memberSchema = z.object({
  name: req("Name"),
  email: z.email().transform((v) => v.toLowerCase()),
  role: z.enum(["institution_admin", "hod", "staff", "student", "parent"]),
  department: opt,
  finance: checkbox,
  password: z.union([z.literal(""), z.string().min(12, "Temporary password must be at least 12 characters")]).optional(),
});

/* Add user (C-EDU-027): accounts added from /users/new. Who may add which role is checked on the server. */
const loginEmail = z.email("Enter a valid email").transform((v) => v.trim().toLowerCase());
const optPhone = z.union([z.literal(""), ugPhone]).optional().transform((v) => (v ? v : undefined));

export const addStaffAccountSchema = z.object({
  name: req("Name").pipe(z.string().max(120)),
  email: loginEmail,
  phone: optPhone,
  role: z.enum(["institution_admin", "hod", "staff"], "Choose a role"),
  department: opt,
  campusId: z.union([z.literal(""), z.uuid()]).optional().transform((v) => (v ? v : null)),
  finance: checkbox,
});

export const addSystemAccountSchema = z.object({
  name: req("Name").pipe(z.string().max(120)),
  email: loginEmail,
  role: z.enum(["system_master", "system_admin", "system_operator"], "Choose a platform role"),
  systemFunction: z.union([z.literal(""), z.enum(["dba", "security", "support", "data_entry"])]).optional().transform((v) => (v ? v : null)),
}).refine((v) => v.role !== "system_operator" || !!v.systemFunction, { message: "Choose the operator's job", path: ["systemFunction"] });

/** Give a student who is already enrolled their own sign-in. */
export const studentLoginSchema = z.object({
  studentId: z.uuid("Choose a student"),
  email: loginEmail,
});

const yesNoBlank = z.enum(["yes", "no", ""]).optional().transform((v) => (v === "yes" ? true : v === "no" ? false : null));

/** Enrol a new student from the Add user page and give them a sign-in. Fills the enrolment record with safe defaults. */
export const quickStudentSchema = z.object({
  firstName: req("First name"),
  lastName: req("Last name"),
  gender: z.enum(["female", "male"], "Choose female or male"),
  dateOfBirth: z.iso.date("Date of birth is required"),
  nationality: req("Nationality"),
  streamId: z.uuid("Choose a class and stream"),
  studentType: z.enum(["day", "boarding"]),
  admittedOn: z.iso.date("Admission date is required"),
  guardianName: req("Parent or guardian name"),
  guardianRelationship: req("Relationship"),
  guardianPhone: ugPhone,
  guardianEmail: z.union([z.email(), z.literal("")]).optional(),
  // The same questions as the full enrolment form (C-EDU-133): yes, no, or blank for not answered.
  consentEnrolment: yesNoBlank, consentDataPrivacy: yesNoBlank, consentCrossBorderStorage: yesNoBlank, consentHealthDetails: yesNoBlank, consentChatClasses: yesNoBlank, consentMedia: yesNoBlank,
  consentBy: z.string().trim().max(120, "Keep the name under 120 characters").optional().default(""),
  email: z.union([z.literal(""), loginEmail]).optional().transform((v) => (v ? v : null)),
});
export type QuickStudentInput = z.infer<typeof quickStudentSchema>;

/** The full enrolment record a quick student form stands for (standard fees). */
export function quickStudentToEnrolment(v: QuickStudentInput) {
  return enrolmentSchema.parse({
    basic: { firstName: v.firstName, lastName: v.lastName, gender: v.gender, dateOfBirth: v.dateOfBirth, nationality: v.nationality },
    admission: { admittedOn: v.admittedOn, streamId: v.streamId, studentType: v.studentType },
    guardians: [{ name: v.guardianName, relationship: v.guardianRelationship, phone: v.guardianPhone, email: v.guardianEmail ?? "", isPrimaryFeePayer: true }],
    health: {},
    logistics: { transport: "none", feePlan: "standard", scholarshipPct: 0, paymentFrequency: "termly" },
    consent: { enrolment: v.consentEnrolment, dataPrivacy: v.consentDataPrivacy, media: v.consentMedia, crossBorderStorage: v.consentCrossBorderStorage, healthDetails: v.consentHealthDetails, chatClasses: v.consentChatClasses, givenBy: v.consentBy },
  });
}

/** Flatten Zod errors into { path: message } for forms. */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = i.path.join(".") || "_form";
    out[k] ??= i.message;
  }
  return out;
}

/* Batch 1 */
export const attendanceSchema = z.object({
  streamId: z.uuid(),
  date: z.iso.date(),
  rows: z.array(z.object({ studentId: z.uuid(), status: z.enum(["present", "late", "absent", "excused"]), note: opt })).min(1, "No students to mark"),
});

export const slotSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional(),
  termId: z.uuid(),
  streamId: z.uuid(),
  subjectId: z.uuid("Choose a subject"),
  teacherId: z.union([z.uuid(), z.literal("")]),
  day: z.coerce.number().int().min(1).max(5),
  period: z.coerce.number().int().min(1).max(12),
  room: opt,
});

export const announcementSchema = z.object({
  title: req("Title").pipe(z.string().max(120)),
  body: req("Message").pipe(z.string().max(2000)),
  audience: z.enum(["all", "staff", "parents", "students", "stream"]),
  streamId: z.union([z.uuid(), z.literal("")]).optional(),
  sms: checkbox,
  email: checkbox,
}).refine((v) => v.audience !== "stream" || !!v.streamId, { path: ["streamId"], message: "Choose the class" });

/** A school event on the calendar (C-EDU-014). A blank start time means all day. */
const hhmm = z.union([z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:30"), z.literal("")]).optional();
export const eventSchema = z.object({
  title: req("Title").pipe(z.string().max(120)),
  details: z.string().trim().max(2000).optional().default(""),
  location: z.string().trim().max(120).optional().default(""),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the day"),
  startTime: hhmm,
  endTime: hhmm,
  audience: z.enum(["all", "staff", "parents", "students", "stream"]),
  streamId: z.union([z.uuid(), z.literal("")]).optional(),
  campusId: z.union([z.uuid(), z.literal("")]).optional(),
  repeat: z.enum(["none", "weekly", "monthly"]).default("none"),
  repeatUntil: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).optional(),
  askRsvp: checkbox,
})
  .refine((v) => v.audience !== "stream" || !!v.streamId, { path: ["streamId"], message: "Choose the class" })
  .refine((v) => !v.endTime || !!v.startTime, { path: ["startTime"], message: "Give a start time with the end time" })
  .refine((v) => !v.endTime || !v.startTime || v.endTime > v.startTime, { path: ["endTime"], message: "The end time is before the start" })
  .refine((v) => !v.repeatUntil || v.repeat !== "none", { path: ["repeat"], message: "Choose how often it repeats" })
  .refine((v) => !v.repeatUntil || v.repeatUntil >= v.day, { path: ["repeatUntil"], message: "The last day is before the first" });

/* Batch 2 */
/** "Housing: 300000, Transport: 100000" → [{ name, amount }]. */
const payLines = z.string().optional().transform((v, ctx) => {
  if (!v?.trim()) return [];
  const out: { name: string; amount: number }[] = [];
  for (const part of v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)) {
    const m = part.match(/^(.+?)\s*[:=]\s*([\d,]+)$/);
    if (!m) { ctx.addIssue({ code: "custom", message: `Write each item as "Name: amount" (problem: ${part})` }); return z.NEVER; }
    out.push({ name: m[1].trim(), amount: Number(m[2].replace(/,/g, "")) });
  }
  return out;
});
const ugx = (label: string) => z.coerce.number({ message: `${label} must be a number` }).int().min(0, `${label} can't be negative`);

export const staffProfileSchema = z.object({
  membershipId: z.uuid("Choose a staff member"),
  staffNo: req("Staff number"),
  jobTitle: req("Job title"),
  contractType: z.enum(["permanent", "contract", "part_time", "volunteer"]),
  startDate: z.iso.date("Start date is required"),
  endDate: z.union([z.iso.date(), z.literal("")]).optional(),
  basicSalary: ugx("Basic salary"),
  allowances: payLines,
  deductions: payLines,
  payMethod: z.enum(["bank", "mobile_money", "cash"]),
  bankName: opt, accountNo: opt, momoPhone: opt, nssfNo: opt, tin: opt,
  annualLeaveDays: z.coerce.number().int().min(0).max(60),
}).superRefine((v, ctx) => {
  if (v.payMethod === "bank" && !v.accountNo) ctx.addIssue({ code: "custom", path: ["accountNo"], message: "Bank account number is needed for bank payment" });
  if (v.payMethod === "mobile_money" && !ugPhone.safeParse(v.momoPhone ?? "").success) ctx.addIssue({ code: "custom", path: ["momoPhone"], message: "A Ugandan mobile number is needed for mobile money" });
});

export const leaveSchema = z.object({
  type: z.enum(["annual", "sick", "maternity", "paternity", "compassionate", "study", "unpaid"]),
  startsOn: z.iso.date("Start date is required"),
  endsOn: z.iso.date("End date is required"),
  reason: opt,
}).refine((v) => v.endsOn >= v.startsOn, { path: ["endsOn"], message: "The end date is before the start date" });

export const vehicleSchema = z.object({ regNo: req("Registration").transform((v) => v.toUpperCase()), capacity: z.coerce.number().int().min(1).max(100), driverName: req("Driver"), driverPhone: ugPhone });
export const routeSchema = z.object({ name: req("Route name"), vehicleId: z.union([z.uuid(), z.literal("")]), stops: z.string().transform((v) => v.split(",").map((x) => x.trim()).filter(Boolean)).pipe(z.array(z.string()).min(1, "Add at least one stop")), termFee: ugx("Term fee") });
export const routeAssignSchema = z.object({ studentId: z.uuid("Choose a student"), routeId: z.uuid("Choose a route"), stop: req("Stop") });
export const hostelSchema = z.object({ name: req("Hostel name"), gender: z.enum(["female", "male", "mixed"]), wardenName: opt });
export const roomSchema = z.object({ hostelId: z.uuid(), name: req("Room name"), beds: z.coerce.number().int().min(1).max(40) });
export const allocateSchema = z.object({ roomId: z.uuid("Choose a room"), studentId: z.uuid("Choose a student") });
export const bookSchema = z.object({ title: req("Title"), author: req("Author"), isbn: opt, category: opt, copies: z.coerce.number().int().min(1).max(500) });
export const issueSchema = z.object({ bookId: z.uuid("Choose a book"), borrower: z.string().regex(/^(student|staff):[0-9a-f-]{36}$/, "Choose a borrower"), days: z.coerce.number().int().min(1).max(60) });
export const itemSchema = z.object({ name: req("Item name"), unit: req("Unit"), reorderLevel: z.coerce.number().int().min(0), supplierId: z.union([z.uuid(), z.literal("")]), openingStock: z.coerce.number().int().min(0) });
export const supplierSchema = z.object({ name: req("Supplier name"), phone: opt, email: opt });
export const movementSchema = z.object({ itemId: z.uuid(), kind: z.enum(["received", "issued", "adjustment"]), qty: z.coerce.number().int().refine((n) => n !== 0, "Quantity can't be zero"), department: opt, note: opt });
export const alumniSchema = z.object({ studentId: z.uuid(), email: opt, phone: opt, occupation: opt, contactOk: checkbox });
export const transcriptSchema = z.object({ studentId: z.uuid("Choose a graduate"), purpose: req("Purpose") });

/* Curriculum step 1 (C-EDU-018): curriculum per class level, subjects, LIN, UNEB index and centre numbers. */

/** LIN, UNEB index, UNEB subject code or centre number: trimmed, spaces removed, upper-cased, blank = none.
    Kept loose (3 to 30 letters, numbers, "/" or "-") because the official formats are unconfirmed. */
export const identifier = (what: string) => z
  .preprocess((v) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, ""),
    z.union([z.literal(""), z.string().regex(/^[A-Z0-9][A-Z0-9/-]{2,29}$/, `${what}: use 3 to 30 letters, numbers, "/" or "-".`)]))
  .transform((v) => (v === "" ? null : v));

export const levelCurriculumSchema = z.object({
  levelId: z.uuid(),
  curriculum: z.enum(["marks", "lsc"]),
});

export const subjectFormSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null),
  name: req("Name").pipe(z.string().min(2, "Give the subject a name").max(80)),
  code: req("School code").pipe(z.string().max(12)).transform((v) => v.toUpperCase()),
  unebCode: identifier("UNEB code"),
  department: req("Department").pipe(z.string().min(2, "Give a department").max(60)),
  category: z.enum(["core", "elective", "extra"]),
  lscElectiveGroup: z.enum(["", "practical", "language", "religious"]).optional().transform((v) => v || null),
  lscCompulsoryLower: checkbox,
  lscCompulsoryUpper: checkbox,
  stage_nursery: checkbox,
  stage_primary: checkbox,
  stage_lower_secondary: checkbox,
  stage_upper_secondary: checkbox,
});

export const studentIdentifiersSchema = z.object({
  id: z.uuid(),
  lin: identifier("LIN"),
  unebIndexNo: identifier("UNEB index number"),
});

/** The school's centre number, plus campus_<uuid> fields for campuses that are their own UNEB centre. */
export const centreNumbersSchema = z.object({ school: identifier("Centre number") }).catchall(z.unknown());

/* Curriculum step 2 (C-EDU-020): topics, learning outcomes and S3–S4 electives. */
const outcomeKinds = z.array(z.enum(["k", "u", "s", "v", "gs"]));

export const topicFormSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null),
  subjectId: z.uuid("Choose a subject"),
  levelId: z.uuid("Choose a class"),
  term: z.coerce.number().int().min(1, "Term 1, 2 or 3").max(3, "Term 1, 2 or 3"),
  theme: z.string().trim().max(200).optional().transform((v) => v || null),
  title: req("Topic").pipe(z.string().max(200)),
  competency: req("Competency").pipe(z.string().max(1000)),
  periods: z.union([z.literal(""), z.coerce.number().int().min(1, "1 to 200 periods").max(200, "1 to 200 periods")]).optional().transform((v) => (v === "" || v == null ? null : v)),
});

/** Kind checkboxes arrive as kind_k, kind_u, … = "on". */
export const outcomeFormSchema = z.object({
  topicId: z.uuid(),
  subtopic: z.string().trim().max(200).optional().transform((v) => v || null),
  text: req("Learning outcome").pipe(z.string().max(1000)),
  kind_k: checkbox, kind_u: checkbox, kind_s: checkbox, kind_v: checkbox, kind_gs: checkbox,
}).transform(({ kind_k, kind_u, kind_s, kind_v, kind_gs, ...rest }) => ({
  ...rest,
  kinds: outcomeKinds.parse(([["k", kind_k], ["u", kind_u], ["s", kind_s], ["v", kind_v], ["gs", kind_gs]] as const).filter(([, on]) => on).map(([k]) => k)),
}));

export const idFormSchema = z.object({ id: z.uuid() });

/** Elective subjects ticked for one learner (subject_<uuid> = "on"); a reason is needed for a change in the exam year. */
export const electivesFormSchema = z.object({
  studentId: z.uuid(),
  reason: z.string().trim().max(300).optional().transform((v) => v || null),
}).catchall(z.unknown()).transform((v) => ({
  studentId: v.studentId,
  reason: v.reason,
  subjectIds: Object.entries(v).filter(([k, on]) => k.startsWith("subject_") && on === "on").map(([k]) => z.uuid().parse(k.slice(8))),
}));

/* ───────── Competency gradebook (curriculum step 3) ───────── */

const round1 = (n: number) => Math.round(n * 10 + Number.EPSILON * 10) / 10;

/**
 * A score box on NCDC's 0 to 3 scale: "2.4" as typed, or a raw mark "7/10" scaled to 3 (→ 2.1). Blank is null.
 * Returns an error message instead of a score when the text can't be read or falls outside 0 to 3.
 */
export function parseCompetencyScore(raw: string): { score: number | null; error?: string } {
  const t = raw.trim().replace(",", ".");
  if (t === "") return { score: null };
  const frac = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (frac) {
    const got = Number(frac[1]), outOf = Number(frac[2]);
    if (!(outOf > 0)) return { score: null, error: `"${raw}": the mark must be out of more than 0` };
    if (got > outOf) return { score: null, error: `"${raw}": the mark is more than it is out of` };
    return { score: round1((got / outOf) * 3) };
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return { score: null, error: `"${raw}" is not a score: type 0 to 3 (like 2.4) or a mark like 7/10` };
  const n = Number(t);
  if (n > 3) return { score: null, error: `"${raw}" is above 3: type a mark like ${n}/10 to scale it` };
  return { score: round1(n) };
}

const competencyScore = z.string().max(20).transform((raw, ctx) => {
  const r = parseCompetencyScore(raw);
  if (r.error) { ctx.addIssue({ code: "custom", message: r.error }); return z.NEVER; }
  return r.score;
});

/**
 * The competency sheet for one subject, class and term. Score boxes are named s:<studentId>:<topicId>; the generic
 * skills comment g:<studentId>, the remark r:<studentId> and the end-of-year assessment e:<studentId>.
 */
export const lscSheetFormSchema = z.object({
  termId: z.uuid(),
  streamId: z.uuid(),
  subjectId: z.uuid(),
  intent: z.enum(["save", "submit"]),
}).catchall(z.unknown()).transform((v, ctx) => {
  const cells: { studentId: string; topicId: string; score: number | null }[] = [];
  const notes = new Map<string, { genericSkills: string | null; remark: string | null; endOfYear: number | null }>();
  const note = (id: string) => notes.get(id) ?? notes.set(id, { genericSkills: null, remark: null, endOfYear: null }).get(id)!;
  for (const [k, val] of Object.entries(v)) {
    const m = k.match(/^([sgre]):([0-9a-f-]{36})(?::([0-9a-f-]{36}))?$/i);
    if (!m || typeof val !== "string") continue;
    const [, kind, studentId, topicId] = m;
    if (kind === "s" && topicId) {
      const r = competencyScore.safeParse(val);
      if (!r.success) { ctx.addIssue({ code: "custom", path: [k], message: r.error.issues[0].message }); continue; }
      cells.push({ studentId, topicId, score: r.data });
    } else if (kind === "e") {
      const r = competencyScore.safeParse(val);
      if (!r.success) { ctx.addIssue({ code: "custom", path: [k], message: r.error.issues[0].message }); continue; }
      note(studentId).endOfYear = r.data;
    } else if (kind === "g" || kind === "r") {
      const text = val.trim().slice(0, 500) || null;
      if (kind === "g") note(studentId).genericSkills = text; else note(studentId).remark = text;
    }
  }
  return { termId: v.termId, streamId: v.streamId, subjectId: v.subjectId, intent: v.intent, cells, notes: [...notes].map(([studentId, n]) => ({ studentId, ...n })) };
});

/** Reopening a published sheet for correction needs a reason (decision 11). */
export const lscReopenSchema = z.object({
  sheetId: z.uuid(),
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters").max(500),
});

const projectPart = z.union([z.literal(""), z.coerce.number().min(0, "0 to 3").max(3, "0 to 3")]).optional().transform((v) => (v === "" || v == null ? null : round1(v)));

/** A learner's project: title, term, optional subject, and the three competencies scored 0 to 3. */
export const projectFormSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null),
  studentId: z.uuid(),
  termId: z.uuid("Choose a term"),
  subjectId: z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null),
  title: req("Project title").pipe(z.string().max(200)),
  implementation: projectPart,
  reporting: projectPart,
  dissemination: projectPart,
  forUneb: checkbox,
});

/* ───────── UNEB results (curriculum step 4, C-EDU-024) ───────── */

const unebGrade = z.enum(["A", "B", "C", "D", "E"], "Grades are A to E");

/**
 * UNEB's UCE results for one class and year, typed from UNEB's release. Boxes: g:<studentId>:<subjectId> (A to E),
 * p:<studentId> (project grade A to E) and r:<studentId> (Result 1, 2 or 3). Blank boxes mean "not recorded".
 */
export const unebResultsFormSchema = z.object({
  yearId: z.uuid(),
  streamId: z.uuid(),
}).catchall(z.unknown()).transform((v, ctx) => {
  const rows = new Map<string, { grades: { subjectId: string; grade: string }[]; projectGrade: string | null; result: 1 | 2 | 3 | null }>();
  const row = (id: string) => rows.get(id) ?? rows.set(id, { grades: [], projectGrade: null, result: null }).get(id)!;
  for (const [k, raw] of Object.entries(v)) {
    const m = k.match(/^([gpr]):([0-9a-f-]{36})(?::([0-9a-f-]{36}))?$/i);
    if (!m || typeof raw !== "string") continue;
    const [, kind, studentId, subjectId] = m;
    const val = raw.trim().toUpperCase();
    const r = row(studentId);
    if (val === "") continue;
    if (kind === "r") {
      if (!["1", "2", "3"].includes(val)) { ctx.addIssue({ code: "custom", path: [k], message: "Result is 1, 2 or 3" }); continue; }
      r.result = Number(val) as 1 | 2 | 3;
      continue;
    }
    const g = unebGrade.safeParse(val);
    if (!g.success) { ctx.addIssue({ code: "custom", path: [k], message: "Grades are A to E" }); continue; }
    if (kind === "p") r.projectGrade = g.data;
    else if (subjectId) r.grades.push({ subjectId, grade: g.data });
  }
  return { yearId: v.yearId, streamId: v.streamId, rows: [...rows].map(([studentId, r]) => ({ studentId, ...r })) };
});

/* ───────── UNEB continuous assessment pack (curriculum step 5, C-EDU-025) ───────── */

/**
 * Which terms count for S3 and S4 (boxes s3_1…s3_3, s4_1…s4_3) and up to four deadlines from UNEB's circular
 * (dl_<n> label, dd_<n> date as YYYY-MM-DD). A deadline needs both a label and a date.
 */
export const unebSettingsFormSchema = z.object({}).catchall(z.unknown()).transform((v, ctx) => {
  const on = (k: string) => v[k] === "on";
  const termsS3 = [1, 2, 3].filter((t) => on(`s3_${t}`));
  const termsS4 = [1, 2, 3].filter((t) => on(`s4_${t}`));
  if (!termsS3.length) ctx.addIssue({ code: "custom", path: ["s3_1"], message: "Tick at least one S3 term" });
  if (!termsS4.length) ctx.addIssue({ code: "custom", path: ["s4_1"], message: "Tick at least one S4 term" });
  const deadlines: { label: string; date: string }[] = [];
  for (let i = 0; i < 4; i++) {
    const label = typeof v[`dl_${i}`] === "string" ? (v[`dl_${i}`] as string).trim().slice(0, 80) : "";
    const date = typeof v[`dd_${i}`] === "string" ? (v[`dd_${i}`] as string).trim() : "";
    if (!label && !date) continue;
    if (!label) { ctx.addIssue({ code: "custom", path: [`dl_${i}`], message: "Give the deadline a name" }); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) { ctx.addIssue({ code: "custom", path: [`dd_${i}`], message: `Pick a date for "${label}"` }); continue; }
    deadlines.push({ label, date });
  }
  return { termsS3, termsS4, deadlines: deadlines.sort((a, b) => a.date.localeCompare(b.date)) };
});

/** Marking a class's scores as sent to UNEB. */
export const unebSubmitSchema = z.object({ yearId: z.uuid(), streamId: z.uuid() });

/** Unlocking a class's scores after they were marked as sent to UNEB needs a reason. */
export const unebUnlockSchema = z.object({
  id: z.uuid(),
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters").max(500),
});

/* Promotion on the Lower Secondary Curriculum and carried-subject resits (C-EDU-031). */
export const lscPromotionFormSchema = z.object({
  lscRule: z.enum(["all", "levels"]),
  lscMinLevel: z.coerce.number({ error: "Enter a level from 0 to 3" }).min(0, "At least 0").max(3, "At most 3"),
  lscMaxBasic: z.coerce.number({ error: "Enter a whole number" }).int("Enter a whole number").min(0, "At least 0").max(12, "At most 12"),
  lscRequireProject: z.string().optional().transform((v) => v === "on" || v === "1"),
});

export const resitFormSchema = z.object({
  id: z.uuid(),
  status: z.enum(["passed", "failed", "waived"]),
  note: z.string().trim().max(300, "Keep the note under 300 characters").optional().transform((v) => v || null),
});

/* Parent change requests and permission slips (C-EDU-038). Empty fields mean "leave as it is". */
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optUgPhone = z.preprocess(blankToUndefined, ugPhone.optional());
const optText = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters`).optional().transform((v) => (v ? v : undefined));
export const profileChangeFormSchema = z.object({
  studentId: z.uuid(),
  guardianName: optText(120),
  guardianPhone: optUgPhone,
  guardianEmail: z.preprocess(blankToUndefined, z.email("Enter a valid email").optional()).transform((v) => (v ? v.toLowerCase() : undefined)),
  guardianOccupation: optText(120),
  studentPhone: optUgPhone,
  bloodGroup: optText(10),
  allergies: optText(300),
  conditions: optText(300),
  doctorContact: optText(200),
  note: optText(500),
});

export const decideChangeSchema = z.object({
  id: z.uuid(),
  decision: z.enum(["approved", "rejected"]),
  reason: optText(300),
});

export const permissionSlipFormSchema = z.object({
  title: z.string().trim().min(3, "Give the slip a title").max(120, "Keep the title under 120 characters"),
  details: z.string().trim().min(10, "Say what parents are agreeing to").max(2000, "Keep the details under 2,000 characters"),
  streamId: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  eventId: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  cost: optText(80),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the last day to answer"),
});

export const slipAnswerSchema = z.object({
  slipId: z.uuid(),
  studentId: z.uuid(),
  answer: z.enum(["yes", "no"], "Choose yes or no"),
  signedName: z.string().trim().min(3, "Type your full name to sign").max(120, "Keep your name under 120 characters"),
  note: optText(300),
});

/* School expenses (C-EDU-041). */
export const expenseFormSchema = z.object({
  spentOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date it was paid"),
  category: z.string().trim().min(2, "Choose a category").max(60),
  description: z.string().trim().min(3, "Say what it was for").max(300, "Keep it under 300 characters"),
  amount: z.coerce.number().int("Whole shillings only").min(1, "Enter the amount").max(10_000_000_000, "That amount is too large"),
  paidTo: z.string().trim().min(2, "Say who was paid").max(120),
  method: z.enum(["mtn_momo", "airtel_money", "bank", "cash"], "Choose how it was paid"),
  reference: z.string().trim().max(80).optional().transform((v) => v || null),
  campusId: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  /** Ticked when the supplier shows a withholding tax exemption (C-EDU-045). */
  whtExempt: z.literal("on").optional().transform((v) => v === "on"),
});
export const voidExpenseSchema = z.object({ id: z.uuid(), reason: z.string().trim().min(5, "Say why it is being voided").max(300) });

/* Refunds (C-EDU-042). */
export const refundRequestSchema = z.object({
  paymentId: z.uuid(),
  amount: z.coerce.number().int("Whole shillings only").min(1, "Enter the amount to refund"),
  reason: z.string().trim().min(5, "Say why the money is being paid back").max(300),
  payoutMethod: z.enum(["mtn_momo", "airtel_money", "bank", "cash"], "Choose how the money goes back"),
});
export const refundDecisionSchema = z.object({ id: z.uuid(), decision: z.enum(["approved", "rejected"]), reason: z.string().trim().max(300).optional().transform((v) => v || null) });
export const refundPaidSchema = z.object({ id: z.uuid(), payoutRef: z.string().trim().max(80).optional().transform((v) => v || null) });
/* School colour, email and payment preferences (C-EDU-039). */
export const schoolPrefsFormSchema = z.object({
  colour: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour").transform((v) => v.toLowerCase()),
  fromName: z.string().trim().max(60, "Keep the name under 60 characters").optional().transform((v) => v || undefined),
  replyTo: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.email("Enter a valid email").optional()).transform((v) => v?.toLowerCase()),
  methods: z.array(z.enum(["mtn_momo", "airtel_money", "bank", "cash"])).max(4),
});

/* Withholding tax settings (C-EDU-045). Rate 0 switches it off. */
export const taxSettingsFormSchema = z.object({
  whtRate: z.coerce.number("Enter a rate").min(0, "The rate can't be below 0").max(30, "The rate can't be over 30%"),
  whtThreshold: z.coerce.number("Enter an amount").int("Whole shillings only").min(0, "The amount can't be below 0").max(1_000_000_000, "That amount is too large"),
  tin: z.string().trim().regex(/^(\d{10})?$/, "A TIN is 10 digits").optional().transform((v) => v ?? ""),
});
