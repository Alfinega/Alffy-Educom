import { API_SCOPES, type ApiScope } from "../api-scopes";

/* OpenAPI 3.1 description of the EDUCOM developer API. The docs pages render from this same object. */

type Schema = Record<string, unknown>;
const str = (description?: string, extra: Schema = {}): Schema => ({ type: "string", ...(description ? { description } : {}), ...extra });
const uuid = (description?: string) => str(description, { format: "uuid" });
const date = (description?: string) => str(description, { format: "date" });
const dateTime = (description?: string) => str(description, { format: "date-time" });
const int = (description?: string): Schema => ({ type: "integer", ...(description ? { description } : {}) });
const num = (description?: string): Schema => ({ type: ["number", "null"], ...(description ? { description } : {}) });
const nullable = (x: Schema): Schema => ({ ...x, type: [x.type as string, "null"] });
const obj = (properties: Record<string, Schema>, required = Object.keys(properties)): Schema => ({ type: "object", properties, required });
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const arr = (items: Schema): Schema => ({ type: "array", items });
const enm = (values: readonly string[], description?: string): Schema => ({ type: "string", enum: values, ...(description ? { description } : {}) });

const schemas: Record<string, Schema> = {
  Error: obj({ error: obj({ code: str("Machine-readable code, e.g. missing_scope"), message: str("What went wrong, in plain words") }) }),
  Pagination: obj({ limit: int(), offset: int(), total: int("Rows matching the filters"), hasMore: { type: "boolean" } }),
  School: obj({
    id: uuid(), name: str(), code: str("EDUCOM school code"), country: str("ISO country code", { example: "UG" }), currency: str("Currency for every amount", { example: "UGX" }),
    motto: nullable(str()), address: nullable(str()), phone: nullable(str()), email: nullable(str()),
    currentTerm: nullable(obj({ id: uuid(), name: str(), number: int(), year: str(), startsOn: date(), endsOn: date() })),
  }),
  Term: obj({ id: uuid(), name: str(), number: int(), yearId: uuid(), year: str(), activeYear: { type: "boolean" }, startsOn: date(), endsOn: date() }),
  Class: obj({ id: uuid("Use as classId elsewhere"), name: str("e.g. S2 East"), level: str("e.g. S2"), levelId: uuid(), stream: str("e.g. East"), stage: str(), capacity: int(), graduating: { type: "boolean" } }),
  Subject: obj({ id: uuid(), name: str(), code: str(), department: str(), category: enm(["core", "elective", "extra"]), stages: arr(str()) }),
  Student: obj({
    id: uuid(), studentNo: str(), admissionNo: str(), firstName: str(), lastName: str(), otherNames: nullable(str()), gender: str(), dateOfBirth: date(),
    nationality: str(), status: str("draft, consent_given, active, suspended, graduated, withdrawn or pending"), studentType: enm(["day", "boarding"]), house: nullable(str()),
    class: nullable(obj({ id: uuid(), name: str() })), createdAt: dateTime(),
  }),
  Result: obj({
    studentId: uuid(), classId: uuid(), termId: uuid(), subject: obj({ id: uuid(), name: str(), code: str() }),
    coursework: num("Out of 100"), exam: num("Out of 100"), total: num("Weighted total out of 100"), grade: nullable(str("Grade from the school's scale")),
  }),
  AttendanceRecord: obj({ studentId: uuid(), classId: uuid(), date: date(), status: enm(["present", "late", "absent", "excused"]), note: nullable(str()), updatedAt: dateTime() }),
  Invoice: obj({
    id: uuid(), number: str(), studentId: uuid(), termId: uuid(), currency: str(), lines: arr(obj({ name: str(), amount: int() })),
    amount: int("Total before discount"), discount: int(), paid: int("Cleared payments"), balance: int("Still owed"), dueOn: date(), status: enm(["unpaid", "partial", "paid", "void"]), createdAt: dateTime(),
  }),
  Payment: obj({
    id: uuid(), invoiceId: uuid(), amount: int(), currency: str(), method: enm(["mtn_momo", "airtel_money", "card", "bank", "cash"]), status: enm(["pending", "cleared", "failed", "refunded"]),
    receiptNo: nullable(str()), providerRef: nullable(str()), clearedAt: nullable(dateTime()), createdAt: dateTime(),
  }),
  Lesson: obj({ id: uuid(), classId: uuid(), day: int("1 = Monday … 5 = Friday"), dayName: str(), period: int(), startsAt: str("HH:MM, Kampala time"), subject: obj({ id: uuid(), name: str() }), teacher: nullable(str()), room: nullable(str()) }),
  Announcement: obj({ id: uuid(), title: str(), body: str(), audience: enm(["all", "staff", "parents", "students", "stream"]), classId: nullable(uuid()), channels: arr(str()), createdAt: dateTime() }),
};

type Param = { name: string; in: "query" | "path"; required?: boolean; description: string; schema: Schema };
const q = (name: string, description: string, schema: Schema = str(), required = false): Param => ({ name, in: "query", required, description, schema });
const paging = [q("limit", "Rows per page, 1–100 (default 50)", int()), q("offset", "Rows to skip (default 0)", int())];

const errors = {
  "401": { description: "Missing, invalid, expired or revoked key", content: { "application/json": { schema: ref("Error") } } },
  "403": { description: "The key lacks the scope, or its owner may not do this", content: { "application/json": { schema: ref("Error") } } },
  "422": { description: "A parameter or the body is invalid", content: { "application/json": { schema: ref("Error") } } },
  "429": { description: "More than 120 requests a minute for this key", content: { "application/json": { schema: ref("Error") } } },
};
const one = (s: Schema) => ({ "200": { description: "OK", content: { "application/json": { schema: obj({ data: s }) } } }, ...errors });
const many = (s: Schema, paged = false) => ({
  "200": { description: "OK", content: { "application/json": { schema: obj(paged ? { data: arr(s), pagination: ref("Pagination") } : { data: arr(s) }) } } }, ...errors,
});

export type Op = {
  method: "get" | "post"; path: string; tag: string; summary: string; description: string; scope: ApiScope;
  parameters?: Param[]; requestBody?: Schema; example?: unknown; responses: Record<string, unknown>;
};

export const OPERATIONS: Op[] = [
  { method: "get", path: "/school", tag: "School", scope: "school:read", summary: "Get the school", description: "The school the key belongs to, with its current term.", responses: one(ref("School")) },
  { method: "get", path: "/terms", tag: "School", scope: "school:read", summary: "List terms", description: "Every term, newest first. Past academic years are read-only in EDUCOM.", responses: many(ref("Term")) },
  { method: "get", path: "/classes", tag: "School", scope: "school:read", summary: "List classes", description: "Classes (level and stream), in school order. Use a class id as classId in other calls.", responses: many(ref("Class")) },
  { method: "get", path: "/subjects", tag: "School", scope: "school:read", summary: "List subjects", description: "Subjects the school teaches.", responses: many(ref("Subject")) },
  {
    method: "get", path: "/students", tag: "Students", scope: "students:read", summary: "List students",
    description: "Students the key's owner may see, with their class in the active year. Staff keys only see classes they teach.",
    parameters: [q("status", "Filter by status, e.g. active"), q("classId", "Only this class", uuid()), q("q", "Search first name, last name or student number"), ...paging],
    responses: many(ref("Student"), true),
  },
  { method: "get", path: "/students/{id}", tag: "Students", scope: "students:read", summary: "Get a student", description: "One student by id.", parameters: [{ name: "id", in: "path", required: true, description: "Student id", schema: uuid() }], responses: one(ref("Student")) },
  {
    method: "get", path: "/results", tag: "Results", scope: "results:read", summary: "List published results",
    description: "Marks per student and subject for a term. Only published results are returned; drafts and submitted marks never leave EDUCOM.",
    parameters: [q("termId", "The term", uuid(), true), q("classId", "Only this class", uuid()), q("studentId", "Only this student", uuid()), ...paging],
    responses: many(ref("Result"), true),
  },
  {
    method: "get", path: "/attendance", tag: "Attendance", scope: "attendance:read", summary: "Get a day's attendance",
    description: "Attendance marks for one school day.", parameters: [q("date", "YYYY-MM-DD", date(), true), q("classId", "Only this class", uuid())], responses: many(ref("AttendanceRecord")),
  },
  {
    method: "post", path: "/attendance", tag: "Attendance", scope: "attendance:write", summary: "Mark attendance",
    description: "Saves a register for one class and day, for example from a biometric gate or a tablet app. The same rules as the Attendance screen apply: no future dates or weekends, only students enrolled in the class, and parents get the usual SMS when a child is newly marked absent today. Sending the same student and date again updates the mark.",
    requestBody: obj({
      classId: uuid(), date: date(),
      records: { ...arr(obj({ studentId: uuid(), status: enm(["present", "late", "absent", "excused"]), note: str("Optional, up to 200 characters") }, ["studentId", "status"])), minItems: 1, maxItems: 200 },
    }),
    example: { classId: "3f1c…", date: "2026-12-14", records: [{ studentId: "9a2e…", status: "present" }, { studentId: "c41b…", status: "absent", note: "Sick" }] },
    responses: { "201": { description: "Saved", content: { "application/json": { schema: obj({ data: obj({ classId: uuid(), date: date(), saved: int(), skipped: int("Records for students not in the class") }) }) } } }, ...errors },
  },
  {
    method: "get", path: "/invoices", tag: "Fees", scope: "fees:read", summary: "List invoices",
    description: "Fee invoices with what has been paid and what is still owed. Amounts are whole units of the school currency (UGX has no cents).",
    parameters: [q("termId", "Only this term", uuid()), q("studentId", "Only this student", uuid()), q("status", "unpaid, partial, paid or void"), ...paging],
    responses: many(ref("Invoice"), true),
  },
  {
    method: "get", path: "/payments", tag: "Fees", scope: "fees:read", summary: "List payments",
    description: "Fee payments, newest first. Mobile money payments are pending until the provider confirms them.",
    parameters: [q("from", "From this day (Kampala time)", date()), q("to", "Up to and including this day", date()), q("invoiceId", "Only this invoice", uuid()), q("status", "pending, cleared, failed or refunded"), ...paging],
    responses: many(ref("Payment"), true),
  },
  {
    method: "get", path: "/timetable", tag: "Timetable", scope: "timetable:read", summary: "Get the timetable",
    description: "Lessons for a term, by day and period.", parameters: [q("termId", "The term", uuid(), true), q("classId", "Only this class", uuid())], responses: many(ref("Lesson")),
  },
  {
    method: "get", path: "/announcements", tag: "Announcements", scope: "announcements:read", summary: "List announcements",
    description: "School announcements, newest first.", parameters: [q("audience", "all, staff, parents, students or stream"), ...paging], responses: many(ref("Announcement"), true),
  },
  {
    method: "post", path: "/announcements", tag: "Announcements", scope: "announcements:write", summary: "Post an announcement",
    description: "Posts an announcement in the EDUCOM app. It passes through the same content filter as the screen. SMS and email sending, which cost credits, are only available from the Announcements screen for now.",
    requestBody: obj({ title: str("Up to 120 characters"), body: str("Up to 2,000 characters"), audience: enm(["all", "staff", "parents", "students", "stream"]), classId: uuid("Required when audience is stream") }, ["title", "body", "audience"]),
    example: { title: "Sports day moved", body: "Sports day is now on Friday 18 December.", audience: "all" },
    responses: { "201": { description: "Posted", content: { "application/json": { schema: obj({ data: ref("Announcement") }) } } }, ...errors },
  },
];

export const TAGS = ["School", "Students", "Results", "Attendance", "Fees", "Timetable", "Announcements"];

export const opId = (o: Op) => `${o.method}-${o.path.replace(/[{}]/g, "").replace(/\//g, "-").replace(/^-/, "")}`;

export function openApiDocument(baseUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const o of OPERATIONS) {
    (paths[o.path] ??= {})[o.method] = {
      operationId: opId(o), tags: [o.tag], summary: o.summary,
      description: `${o.description}\n\nScope: \`${o.scope}\` (${API_SCOPES[o.scope].label}).`,
      security: [{ bearerAuth: [] }, { apiKeyHeader: [] }],
      ...(o.parameters ? { parameters: o.parameters } : {}),
      ...(o.requestBody ? { requestBody: { required: true, content: { "application/json": { schema: o.requestBody, ...(o.example ? { example: o.example } : {}) } } } } : {}),
      responses: o.responses,
      "x-educom-scope": o.scope,
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "EDUCOM API", version: "1.0.0",
      description: "Read and write your school's EDUCOM data from your own systems. Every key belongs to one school and one person, and can never do more than that person can do in EDUCOM.",
      contact: { name: "EDUCOM", url: `${baseUrl}/contact` },
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    tags: TAGS.map((name) => ({ name })),
    paths,
    components: {
      schemas,
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", description: "Authorization: Bearer edu_…" },
        apiKeyHeader: { type: "apiKey", in: "header", name: "x-api-key" },
      },
    },
  };
}
