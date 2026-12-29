import image from "@educom/brain/gen/educom.image.json";
import type { ApiScope } from "../api-scopes";
import { METHOD_SCOPES } from "./scopes";

// Reads the API reference from the compiled .proto (descriptors with their comments), so the docs can't drift from the code.

type Loc = { path?: number[]; leadingComments?: string };
type FieldD = { name: string; jsonName?: string; label?: string; type: string; typeName?: string; proto3Optional?: boolean };
type MsgD = { name: string; field?: FieldD[] };
type MethodD = { name: string; inputType: string; outputType: string; options?: { idempotencyLevel?: string } };
type SvcD = { name: string; method: MethodD[] };
type FileD = { package: string; messageType: MsgD[]; service: SvcD[]; sourceCodeInfo?: { location: Loc[] } };

const file = (image as unknown as { file: FileD[] }).file[0];
const comments = new Map((file.sourceCodeInfo?.location ?? []).filter((l) => l.leadingComments && l.path).map((l) => [l.path!.join("."), l.leadingComments!.trim().replace(/\s*\n\s*/g, " ")]));
const msgIndex = new Map(file.messageType.map((m, i) => [m.name, i]));

const TYPES: Record<string, string> = {
  TYPE_STRING: "string", TYPE_INT32: "integer", TYPE_INT64: "integer (sent as a string in JSON)", TYPE_BOOL: "boolean", TYPE_DOUBLE: "number", TYPE_BYTES: "bytes (base64 in JSON)",
};
const short = (t?: string) => (t ?? "").split(".").pop()!;

export type RefField = { name: string; json: string; type: string; doc: string; optional: boolean; repeated: boolean };
export type RefMethod = { name: string; path: string; doc: string; scope: ApiScope; readOnly: boolean; input: string; output: string };
export type RefService = { name: string; doc: string; methods: RefMethod[] };

export const PACKAGE = file.package;

export const SERVICES: RefService[] = file.service.map((s, si) => ({
  name: s.name,
  doc: comments.get(`6.${si}`) ?? "",
  methods: s.method.map((m, mi) => ({
    name: m.name,
    path: `/${file.package}.${s.name}/${m.name}`,
    doc: comments.get(`6.${si}.2.${mi}`) ?? "",
    scope: METHOD_SCOPES[`${file.package}.${s.name}/${m.name}`],
    readOnly: m.options?.idempotencyLevel === "NO_SIDE_EFFECTS",
    input: short(m.inputType),
    output: short(m.outputType),
  })),
}));

export function messageFields(name: string): RefField[] {
  const i = msgIndex.get(name);
  if (i == null) return [];
  return (file.messageType[i].field ?? []).map((f, fi) => {
    const repeated = f.label === "LABEL_REPEATED";
    const base = f.typeName ? (short(f.typeName) === "Timestamp" ? "timestamp (RFC 3339 in JSON)" : short(f.typeName)) : TYPES[f.type] ?? f.type;
    return { name: f.name, json: f.jsonName ?? f.name, type: repeated ? `list of ${base}` : base, doc: comments.get(`4.${i}.2.${fi}`) ?? "", optional: !!f.proto3Optional, repeated };
  });
}

/** Message types used by a message's fields, in first-use order, so the docs can show them once. */
export function nestedMessages(name: string, seen = new Set<string>()): string[] {
  const i = msgIndex.get(name);
  if (i == null) return [];
  const out: string[] = [];
  for (const f of file.messageType[i].field ?? []) {
    const t = short(f.typeName);
    if (f.typeName && msgIndex.has(t) && !seen.has(t)) {
      seen.add(t);
      out.push(t, ...nestedMessages(t, seen));
    }
  }
  return out;
}

/** A sample request body for each method, used in the curl examples. */
export const EXAMPLES: Record<string, object> = {
  ListStudents: { page: { limit: 20 }, status: "active" },
  GetStudent: { id: "…" },
  ListResults: { termId: "…", classId: "…" },
  ListAttendance: { date: "2027-02-08" },
  MarkAttendance: { classId: "…", date: "2027-02-08", marks: [{ studentId: "…", status: "present" }, { studentId: "…", status: "absent", note: "Sick" }] },
  ListInvoices: { status: "partial", page: { limit: 50 } },
  ListPayments: { from: "2027-02-01", to: "2027-02-28" },
  ListLessons: { termId: "…", classId: "…" },
  ListAnnouncements: { page: { limit: 10 } },
  PostAnnouncement: { title: "Sports day", body: "Sports day is on Friday. Parents are welcome from 9am.", audience: "parents" },
};
