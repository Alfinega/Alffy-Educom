/**
 * The REST API (/api/v1) as a table over the ConnectRPC methods. Every REST call runs the same
 * ConnectRPC method in-process, so the two APIs share one implementation, one set of checks and
 * the same JSON fields. The docs and the OpenAPI file read this table too.
 */

export type RestEndpoint = {
  /** HTTP method. */
  verb: "GET" | "POST";
  /** Path under /api/v1. {id} is a path parameter. */
  path: string;
  /** The ConnectRPC method it runs, as "Service/Method". */
  rpc: string;
  /** HTTP status on success. */
  status: 200 | 201;
  /** Query parameters, by their camelCase JSON name; limit and offset fill `page`. */
  query?: string[];
  /** Path parameters, copied into the request message by name. */
  params?: string[];
};

export const REST_BASE = "/api/v1";

export const REST_ENDPOINTS: RestEndpoint[] = [
  { verb: "GET", path: "/school", rpc: "SchoolService/GetSchool", status: 200 },
  { verb: "GET", path: "/terms", rpc: "SchoolService/ListTerms", status: 200 },
  { verb: "GET", path: "/classes", rpc: "SchoolService/ListClasses", status: 200 },
  { verb: "GET", path: "/subjects", rpc: "SchoolService/ListSubjects", status: 200 },
  { verb: "GET", path: "/students", rpc: "StudentService/ListStudents", status: 200, query: ["status", "classId", "query", "limit", "offset"] },
  { verb: "GET", path: "/students/{id}", rpc: "StudentService/GetStudent", status: 200, params: ["id"] },
  { verb: "GET", path: "/results", rpc: "ResultService/ListResults", status: 200, query: ["termId", "classId", "studentId", "limit", "offset"] },
  { verb: "GET", path: "/attendance", rpc: "AttendanceService/ListAttendance", status: 200, query: ["date", "classId"] },
  { verb: "POST", path: "/attendance", rpc: "AttendanceService/MarkAttendance", status: 200 },
  { verb: "POST", path: "/qr-registers", rpc: "AttendanceService/OpenQrRegister", status: 201 },
  { verb: "GET", path: "/qr-registers/{id}", rpc: "AttendanceService/GetQrRegister", status: 200, params: ["id"] },
  { verb: "POST", path: "/qr-registers/{id}/close", rpc: "AttendanceService/CloseQrRegister", status: 200, params: ["id"] },
  { verb: "GET", path: "/invoices", rpc: "FeeService/ListInvoices", status: 200, query: ["termId", "studentId", "status", "limit", "offset"] },
  { verb: "GET", path: "/payments", rpc: "FeeService/ListPayments", status: 200, query: ["from", "to", "invoiceId", "status", "limit", "offset"] },
  { verb: "GET", path: "/timetable", rpc: "TimetableService/ListLessons", status: 200, query: ["termId", "classId"] },
  { verb: "GET", path: "/announcements", rpc: "AnnouncementService/ListAnnouncements", status: 200, query: ["audience", "limit", "offset"] },
  { verb: "POST", path: "/announcements", rpc: "AnnouncementService/PostAnnouncement", status: 201 },
  { verb: "GET", path: "/online-classes", rpc: "OnlineClassService/ListOnlineClasses", status: 200, query: ["status", "limit", "offset"] },
  { verb: "POST", path: "/online-classes", rpc: "OnlineClassService/ScheduleOnlineClass", status: 201 },
  { verb: "POST", path: "/online-classes/{id}/cancel", rpc: "OnlineClassService/CancelOnlineClass", status: 200, params: ["id"] },
  { verb: "GET", path: "/online-classes/{id}/attendance", rpc: "OnlineClassService/ListOnlineClassAttendance", status: 200, params: ["id"] },
  { verb: "GET", path: "/todos", rpc: "TodoService/ListTodos", status: 200, query: ["includeDone"] },
  { verb: "POST", path: "/todos", rpc: "TodoService/CreateTodo", status: 201 },
  { verb: "POST", path: "/todos/{id}", rpc: "TodoService/UpdateTodo", status: 200, params: ["id"] },
  { verb: "POST", path: "/todos/{id}/complete", rpc: "TodoService/CompleteTodo", status: 200, params: ["id"] },
  { verb: "POST", path: "/todos/{id}/delete", rpc: "TodoService/DeleteTodo", status: 200, params: ["id"] },
];

/** The REST endpoint for a ConnectRPC method name such as "ListStudents". */
export const restFor = (method: string) => REST_ENDPOINTS.find((e) => e.rpc.endsWith(`/${method}`));

/** Finds the endpoint for a verb and a path under /api/v1, with its path parameters. */
export function matchRest(verb: string, path: string): { endpoint: RestEndpoint; params: Record<string, string> } | { allowed: string[] } | null {
  const parts = path.replace(/\/+$/, "").split("/");
  const allowed: string[] = [];
  for (const e of REST_ENDPOINTS) {
    const want = e.path.split("/");
    if (want.length !== parts.length) continue;
    const params: Record<string, string> = {};
    if (!want.every((w, i) => (w.startsWith("{") ? (params[w.slice(1, -1)] = decodeURIComponent(parts[i])) !== "" : w === parts[i]))) continue;
    if (e.verb === verb) return { endpoint: e, params };
    allowed.push(e.verb);
  }
  return allowed.length ? { allowed } : null;
}
