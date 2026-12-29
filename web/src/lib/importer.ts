import { z } from "zod";
import { csvObjects } from "./csv";
import { CONSENT_FIELDS, type Answer, type ConsentField } from "./consent-rules";
import { BIO_FIELDS, cleanValue, type Store } from "./biodata-fields";

export type RowError = { line: number; message: string };
export const MAX_ROWS = 1000;

const ugPhone = z.string().transform((v) => v.replace(/[\s-]/g, "")).pipe(z.string().regex(/^(\+?256|0)7\d{8}$/, "guardian_phone must be a Ugandan mobile number"))
  .transform((v) => v.replace(/^0/, "+256").replace(/^256/, "+256"));

/** 2011-03-14, 14/03/2011 or 14-03-2011 (day first, as Ugandan schools write dates). */
export function parseDate(v: string): string | null {
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const yesNo = (name: string) => z.string().optional().transform((v, c) => ((v ?? "").trim() ? yesNoValue(v!, name, c) : false));
const yesNoValue = (v: string, name: string, c: z.RefinementCtx): boolean => {
  const x = v.trim().toLowerCase();
  if (["yes", "y", "true", "1"].includes(x)) return true;
  if (["no", "n", "false", "0"].includes(x)) return false;
  c.addIssue({ code: "custom", message: `${name} must be yes or no` }); return z.NEVER;
};
/** A parent's answer: yes, no, or null when the cell is blank. A blank is never read as an answer (C-EDU-133). */
const answer = (name: string) => z.string().optional().transform((v, c): Answer => (v ?? "").trim() ? yesNoValue(v!, name, c) : null);
const optText = (max = 200) => z.string().optional().transform((v) => v?.trim() || undefined).pipe(z.string().max(max).optional());
const optPhone = (name: string) => z.string().optional().transform((v, c) => {
  const x = (v ?? "").replace(/[\s-]/g, "");
  if (!x) return undefined;
  if (!/^(\+?256|0)7\d{8}$/.test(x)) { c.addIssue({ code: "custom", message: `${name} must be a Ugandan mobile number` }); return z.NEVER; }
  return x.replace(/^0/, "+256").replace(/^256/, "+256");
});
const optEmail = (name: string) => z.union([z.literal(""), z.email(`${name} isn't a valid email`)]).optional();
const pick = <T extends string>(name: string, opts: readonly T[], dflt: T) => z.string().optional().transform((v, c) => {
  const x = (v ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!x) return dflt;
  if ((opts as readonly string[]).includes(x)) return x as T;
  c.addIssue({ code: "custom", message: `${name} must be one of ${opts.join(", ")}` }); return z.NEVER;
});

const STUDENT_EXTRA = {
  national_id: optText(30), phone: optPhone("phone"), lin: optText(30),
  previous_school: optText(), transfer_reason: optText(),
  admitted_on: z.string().optional().transform((v, c) => (!v?.trim() ? undefined : parseDate(v.trim()) ?? (c.addIssue({ code: "custom", message: "admitted_on must be like 2027-02-01 or 01/02/2027" }), z.NEVER))),
  blood_group: optText(10), allergies: optText(), medical_conditions: optText(), doctor_contact: optText(),
  last_class: optText(40), last_average: optText(20),
  transport: pick("transport", ["none", "school_bus", "private"] as const, "none"),
  fee_plan: pick("fee_plan", ["standard", "sibling", "staff_child"] as const, "standard"),
  scholarship_pct: z.string().optional().transform((v, c) => {
    if (!v?.trim()) return 0;
    const n = Number(v.replace("%", "").trim());
    if (!Number.isFinite(n) || n < 0 || n > 100) { c.addIssue({ code: "custom", message: "scholarship_pct must be 0 to 100" }); return z.NEVER; }
    return n;
  }),
  payment_frequency: pick("payment_frequency", ["termly", "monthly", "annually"] as const, "termly"),
  consent_enrolment: answer("consent_enrolment"), consent_privacy: answer("consent_privacy"), consent_cross_border: answer("consent_cross_border"),
  consent_health: answer("consent_health"), consent_chat_classes: answer("consent_chat_classes"), consent_media: answer("consent_media"), consent_given_by: optText(120),
  guardian_occupation: optText(80),
  guardian2_name: optText(120), guardian2_relationship: optText(40), guardian2_phone: optPhone("guardian2_phone"), guardian2_email: optEmail("guardian2_email"), guardian2_occupation: optText(80),
  // Students who were at the school before EDUCOM (C-EDU-052): their own admission number, when and in which class they joined.
  admission_no: optText(40), entry_class: optText(40),
  joined_on: z.string().optional().transform((v, c) => (!v?.trim() ? undefined : parseDate(v.trim()) ?? (c.addIssue({ code: "custom", message: "joined_on must be like 2024-02-05 or 05/02/2024" }), z.NEVER))),
};

/* The rest of the biodata (C-EDU-052), one column per field in lib/biodata-fields.ts, named in snake_case.
   Fields the template already had keep their old column (blood_group, allergies, medical_conditions, doctor_contact, last_class, last_average). */
const OLD_COLUMN: Record<string, string> = { bloodGroup: "blood_group", allergies: "allergies", conditions: "medical_conditions", doctorContact: "doctor_contact", lastClass: "last_class", lastAverage: "last_average" };
const snake = (k: string) => k.replace(/([A-Z])/g, "_$1").replace(/(\d+)/g, "_$1").toLowerCase().replace(/^_/, "");
export const BIO_COLUMNS = BIO_FIELDS.map((f) => ({ f, col: OLD_COLUMN[f.key] ?? snake(f.key) }));
const NEW_BIO_COLUMNS = BIO_COLUMNS.filter((x) => !OLD_COLUMN[x.f.key]).map((x) => x.col);

/** The template's columns, in order: the required ones first, then every other enrolment field. */
export const STUDENT_COLUMNS = [
  "first_name", "last_name", "other_names", "gender", "date_of_birth", "class", "student_type", "house", "nationality",
  "guardian_name", "guardian_relationship", "guardian_phone", "guardian_email", ...Object.keys(STUDENT_EXTRA), ...NEW_BIO_COLUMNS,
];

const studentRow = z.object({
  first_name: z.string().min(1, "first_name is missing"),
  last_name: z.string().min(1, "last_name is missing"),
  other_names: z.string().optional(),
  gender: z.string().transform((g) => g.toLowerCase()).pipe(z.enum(["m", "f", "male", "female"], "gender must be M or F")).transform((g) => (g.startsWith("m") ? "male" : "female")),
  date_of_birth: z.string().transform((v, c) => parseDate(v) ?? (c.addIssue({ code: "custom", message: "date_of_birth must be like 2011-03-14 or 14/03/2011" }), z.NEVER)),
  class: z.string().min(1, "class is missing (e.g. S1 East)"),
  student_type: z.string().optional().transform((v) => (v?.toLowerCase().startsWith("b") ? "boarding" : "day")),
  house: z.string().optional(),
  nationality: z.string().optional().transform((v) => v || "Ugandan"),
  guardian_name: z.string().min(1, "guardian_name is missing"),
  guardian_relationship: z.string().optional().transform((v) => v || "Parent"),
  guardian_phone: ugPhone,
  guardian_email: z.union([z.literal(""), z.email("guardian_email isn't a valid email")]).optional(),
  // Every other field of the enrolment form (C-EDU-035). All optional; blank means not given.
  ...STUDENT_EXTRA,
});
export type StudentRow = z.output<typeof studentRow> & { streamId: string; line: number; bio: Record<Store, Record<string, string>> };

/** A row's biodata, checked field by field like the edit form. */
function rowBio(r: Record<string, string>): { bio: Record<Store, Record<string, string>> } | { error: string } {
  const bio: Record<Store, Record<string, string>> = { profile: {}, private: {}, health: {}, history: {} };
  for (const { f, col } of BIO_COLUMNS) {
    const raw = r[col];
    if (raw == null || !String(raw).trim()) continue;
    // Old free-text columns keep taking any text, as before.
    const v = OLD_COLUMN[f.key] ? String(raw).trim().slice(0, 200) : cleanValue(f, raw);
    if (typeof v !== "string") return { error: `${col}: ${v.error.split(": ").slice(1).join(": ") || v.error}` };
    if (v) bio[f.store][f.key] = v;
  }
  return { bio };
}

/** The consent columns and the question each one answers (C-EDU-133). */
export const CONSENT_COLUMN = { enrolment: "consent_enrolment", dataPrivacy: "consent_privacy", crossBorderStorage: "consent_cross_border", healthDetails: "consent_health", chatClasses: "consent_chat_classes", media: "consent_media" } as const satisfies Record<ConsentField, string>;
export const rowAnswers = (r: Pick<StudentRow, (typeof CONSENT_COLUMN)[ConsentField]>) => Object.fromEntries(CONSENT_FIELDS.map((f) => [f, r[CONSENT_COLUMN[f]]])) as Record<ConsentField, Answer>;
function consentProblem(r: z.output<typeof studentRow>, hasHealth: boolean): string | null {
  if (r.consent_enrolment === false) return "consent_enrolment is no, so this student can't be enrolled";
  if (r.consent_privacy === false) return "consent_privacy is no, so this student can't be enrolled in EDUCOM";
  if (r.consent_health === false && hasHealth) return "consent_health is no, so leave the health columns empty";
  if (!r.consent_given_by && CONSENT_FIELDS.some((f) => r[CONSENT_COLUMN[f]] === true)) return "consent_given_by is missing: write which parent or guardian said yes";
  return null;
}
/** The questions this file leaves unanswered, with how many rows and the first few line numbers, so the school knows what to ask. */
export function missingAnswers(rows: StudentRow[]): { field: ConsentField; column: string; count: number; lines: number[] }[] {
  return CONSENT_FIELDS.map((field) => { const l = rows.filter((r) => r[CONSENT_COLUMN[field]] === null).map((r) => r.line); return { field, column: CONSENT_COLUMN[field], count: l.length, lines: l.slice(0, 10) }; }).filter((x) => x.count);
}

const staffRow = z.object({
  name: z.string().min(2, "name is missing"),
  email: z.email("email isn't valid").transform((v) => v.toLowerCase()),
  role: z.string().transform((r) => r.toLowerCase()).pipe(z.enum(["staff", "hod"], "role must be staff or hod")),
  department: z.string().optional(),
  phone: z.union([z.literal(""), ugPhone]).optional(),
}).refine((v) => v.role !== "hod" || !!v.department, { message: "an HOD needs a department" });
export type StaffRow = z.output<typeof staffRow> & { line: number };

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "invalid";
const DATE_MIN = "1990-01-01";

/** Check every row before anything is saved. `streams` maps "s1 east" -> stream id. */
export function checkStudents(text: string, streams: Map<string, string>): { rows: StudentRow[]; errors: RowError[]; headers: string[] } {
  const { headers, rows } = csvObjects(text);
  const errors: RowError[] = [];
  const need = ["first_name", "last_name", "gender", "date_of_birth", "class", "guardian_name", "guardian_phone"];
  const missing = need.filter((h) => !headers.includes(h));
  if (missing.length) return { rows: [], errors: [{ line: 1, message: `Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}` }], headers };
  if (rows.length > MAX_ROWS) return { rows: [], errors: [{ line: 1, message: `Up to ${MAX_ROWS} rows per file. Split the file.` }], headers };
  const out: StudentRow[] = [];
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    const line = i + 2;
    const p = studentRow.safeParse(r);
    if (!p.success) return void errors.push({ line, message: firstIssue(p.error) });
    const streamId = streams.get(p.data.class.toLowerCase().replace(/\s+/g, " "));
    if (!streamId) return void errors.push({ line, message: `class “${p.data.class}” doesn't match any class (use e.g. ${[...streams.keys()][0]?.toUpperCase() ?? "S1 East"})` });
    if (p.data.date_of_birth < DATE_MIN || p.data.date_of_birth > new Date().toISOString().slice(0, 10)) return void errors.push({ line, message: "date_of_birth is out of range" });
    const key = `${p.data.first_name}|${p.data.last_name}|${p.data.date_of_birth}`.toLowerCase();
    if (seen.has(key)) return void errors.push({ line, message: "same student appears twice in the file" });
    if (p.data.admission_no) {
      const adm = `adm:${p.data.admission_no.toLowerCase()}`;
      if (seen.has(adm)) return void errors.push({ line, message: `admission_no ${p.data.admission_no} appears twice in the file` });
      seen.add(adm);
    }
    const b = rowBio(r);
    if ("error" in b) return void errors.push({ line, message: b.error });
    const c = consentProblem(p.data, Object.keys(b.bio.health).length > 0);
    if (c) return void errors.push({ line, message: c });
    seen.add(key);
    out.push({ ...p.data, streamId, line, bio: b.bio });
  });
  return { rows: out, errors, headers };
}

export function checkStaff(text: string): { rows: StaffRow[]; errors: RowError[]; headers: string[] } {
  const { headers, rows } = csvObjects(text);
  const missing = ["name", "email", "role"].filter((h) => !headers.includes(h));
  if (missing.length) return { rows: [], errors: [{ line: 1, message: `Missing columns: ${missing.join(", ")}` }], headers };
  if (rows.length > MAX_ROWS) return { rows: [], errors: [{ line: 1, message: `Up to ${MAX_ROWS} rows per file.` }], headers };
  const out: StaffRow[] = [], errors: RowError[] = [], seen = new Set<string>();
  rows.forEach((r, i) => {
    const line = i + 2;
    const p = staffRow.safeParse(r);
    if (!p.success) return void errors.push({ line, message: firstIssue(p.error) });
    if (seen.has(p.data.email)) return void errors.push({ line, message: "email appears twice in the file" });
    seen.add(p.data.email);
    out.push({ ...p.data, line });
  });
  return { rows: out, errors, headers };
}

const STUDENT_SAMPLE: Record<string, string> = {
  first_name: "Amina", last_name: "Nakato", gender: "F", date_of_birth: "14/03/2012", class: "S1 East", student_type: "day", nationality: "Ugandan",
  guardian_name: "Sarah Nakato", guardian_relationship: "Mother", guardian_phone: "0772123456", guardian_email: "sarah@example.com",
  allergies: "Peanuts", transport: "none", fee_plan: "standard", scholarship_pct: "0", payment_frequency: "termly",
  consent_enrolment: "yes", consent_privacy: "yes", consent_cross_border: "yes", consent_health: "yes", consent_chat_classes: "yes", consent_media: "no", consent_given_by: "Sarah Nakato", guardian_occupation: "Teacher",
};
export const STUDENT_TEMPLATE = `${STUDENT_COLUMNS.join(",")}\n${STUDENT_COLUMNS.map((c) => STUDENT_SAMPLE[c] ?? "").join(",")}`;
export const STAFF_TEMPLATE = "name,email,role,department,phone\nJames Okello,j.okello@example.com,staff,Mathematics,0752123456";


/* Admissions applications from a spreadsheet (C-EDU-035). Same checks as the admissions form. */
const applicationRow = z.object({
  first_name: z.string().min(1, "first_name is missing"),
  last_name: z.string().min(1, "last_name is missing"),
  gender: z.string().transform((g) => g.toLowerCase()).pipe(z.enum(["m", "f", "male", "female"], "gender must be M or F")).transform((g) => (g.startsWith("m") ? "male" : "female")),
  date_of_birth: z.string().transform((v, c) => parseDate(v) ?? (c.addIssue({ code: "custom", message: "date_of_birth must be like 2014-03-14 or 14/03/2014" }), z.NEVER)),
  nationality: z.string().optional().transform((v) => v || "Ugandan"),
  class_applied: z.string().min(1, "class_applied is missing (e.g. S1)"),
  previous_school: optText(), last_results: optText(),
  guardian_name: z.string().min(1, "guardian_name is missing"),
  guardian_relationship: z.string().optional().transform((v) => v || "Parent"),
  guardian_phone: ugPhone,
  guardian_email: z.union([z.literal(""), z.email("guardian_email isn't a valid email")]).optional(),
  birth_certificate: yesNo("birth_certificate"), report_card: yesNo("report_card"), photo: yesNo("photo"),
  notes: optText(500),
});
export type ApplicationRow = z.output<typeof applicationRow> & { levelId: string; line: number };

export const APPLICATION_COLUMNS = ["first_name", "last_name", "gender", "date_of_birth", "nationality", "class_applied", "previous_school", "last_results",
  "guardian_name", "guardian_relationship", "guardian_phone", "guardian_email", "birth_certificate", "report_card", "photo", "notes"];

/** `levels` maps "s1" -> level id. */
export function checkApplications(text: string, levels: Map<string, string>): { rows: ApplicationRow[]; errors: RowError[]; headers: string[] } {
  const { headers, rows } = csvObjects(text);
  const missing = ["first_name", "last_name", "gender", "date_of_birth", "class_applied", "guardian_name", "guardian_phone"].filter((h) => !headers.includes(h));
  if (missing.length) return { rows: [], errors: [{ line: 1, message: `Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}` }], headers };
  if (rows.length > MAX_ROWS) return { rows: [], errors: [{ line: 1, message: `Up to ${MAX_ROWS} rows per file. Split the file.` }], headers };
  const out: ApplicationRow[] = [], errors: RowError[] = [], seen = new Set<string>();
  rows.forEach((r, i) => {
    const line = i + 2;
    const p = applicationRow.safeParse(r);
    if (!p.success) return void errors.push({ line, message: firstIssue(p.error) });
    const levelId = levels.get(p.data.class_applied.toLowerCase().replace(/\s+/g, " "));
    if (!levelId) return void errors.push({ line, message: `class_applied “${p.data.class_applied}” doesn't match any class level (use e.g. ${[...levels.keys()][0]?.toUpperCase() ?? "S1"})` });
    const key = `${p.data.first_name}|${p.data.last_name}|${p.data.date_of_birth}`.toLowerCase();
    if (seen.has(key)) return void errors.push({ line, message: "same applicant appears twice in the file" });
    seen.add(key);
    out.push({ ...p.data, levelId, line });
  });
  return { rows: out, errors, headers };
}

export const APPLICATION_TEMPLATE = `${APPLICATION_COLUMNS.join(",")}\nBrian,Okello,M,02/05/2014,Ugandan,S1,Kololo Primary,PLE aggregate 8,Grace Okello,Mother,0772123456,grace@example.com,yes,yes,no,`;
