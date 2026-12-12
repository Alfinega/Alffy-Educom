import { z } from "zod";
import { csvObjects } from "./csv";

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
});
export type StudentRow = z.output<typeof studentRow> & { streamId: string; line: number };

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
    seen.add(key);
    out.push({ ...p.data, streamId, line });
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

export const STUDENT_TEMPLATE = "first_name,last_name,other_names,gender,date_of_birth,class,student_type,house,guardian_name,guardian_relationship,guardian_phone,guardian_email\nAmina,Nakato,,F,14/03/2012,S1 East,day,,Sarah Nakato,Mother,0772123456,sarah@example.com";
export const STAFF_TEMPLATE = "name,email,role,department,phone\nJames Okello,j.okello@example.com,staff,Mathematics,0752123456";
