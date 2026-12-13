import { createClient, type Interceptor } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import {
  AnnouncementService, AttendanceService, FeeService, ResultService, SchoolService, StudentService, TimetableService,
} from "./gen/educom/v1/educom_pb";

export const DEFAULT_BASE_URL = "https://educom.alfinega.com";

/**
 * A typed client for the EDUCOM API at /api/rpc. Works anywhere fetch works: browsers, React Native and Tauri.
 * Pass an API key (server-to-server) or let the app's own session cookie/headers through `headers`.
 */
export function createEducomClient(opts: { baseUrl?: string; apiKey?: string; headers?: () => Record<string, string> } = {}) {
  const auth: Interceptor = (next) => (req) => {
    if (opts.apiKey) req.header.set("Authorization", `Bearer ${opts.apiKey}`);
    for (const [k, v] of Object.entries(opts.headers?.() ?? {})) req.header.set(k, v);
    return next(req);
  };
  const transport = createConnectTransport({ baseUrl: `${opts.baseUrl ?? DEFAULT_BASE_URL}/api/rpc`, interceptors: [auth] });
  return {
    schools: createClient(SchoolService, transport),
    students: createClient(StudentService, transport),
    attendance: createClient(AttendanceService, transport),
    results: createClient(ResultService, transport),
    fees: createClient(FeeService, transport),
    timetable: createClient(TimetableService, transport),
    announcements: createClient(AnnouncementService, transport),
  };
}
export type EducomClient = ReturnType<typeof createEducomClient>;
