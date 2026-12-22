import "server-only";
import { Code, ConnectError, createContextKey, type HandlerContext, type Interceptor } from "@connectrpc/connect";
import { ZodError } from "zod";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { auth } from "../better-auth";
import { buildCtx, Forbidden, runAsApiKey, type Ctx } from "../auth";
import { audit } from "../audit";
import { UserError } from "../errors";
import { API_SCOPES, toPermissions, type ApiScope } from "../api-scopes";
import { apiPlansOf } from "../platform-pay";
import { API_PLAN_LABEL, currentApiPlan, kampalaDay } from "../platform-pay-rules";

/** The scope each method needs, keyed by "educom.v1.Service/Method". */
export const METHOD_SCOPES: Record<string, ApiScope> = {
  "educom.v1.SchoolService/GetSchool": "school:read",
  "educom.v1.SchoolService/ListTerms": "school:read",
  "educom.v1.SchoolService/ListClasses": "school:read",
  "educom.v1.SchoolService/ListSubjects": "school:read",
  "educom.v1.SchoolService/ListCurrencies": "school:read",
  "educom.v1.GameService/ListGames": "lab:read",
  "educom.v1.GameService/GetGame": "lab:read",
  "educom.v1.GameService/CreateGame": "lab:write",
  "educom.v1.GameService/StartPractice": "lab:write",
  "educom.v1.GameService/JoinGame": "lab:write",
  "educom.v1.GameService/StepGame": "lab:write",
  "educom.v1.GameService/AnswerGame": "lab:write",
  "educom.v1.SimService/ListSimulations": "lab:read",
  "educom.v1.SimService/RunSimulation": "lab:read",
  "educom.v1.SimService/ListSimActivities": "lab:read",
  "educom.v1.SimService/GetSimActivity": "lab:read",
  "educom.v1.SimService/CreateSimActivity": "lab:write",
  "educom.v1.SimService/SubmitSimAnswer": "lab:write",
  "educom.v1.SimService/ReplySimAnswer": "lab:write",
  "educom.v1.SimService/CloseSimActivity": "lab:write",
  "educom.v1.SimService/ListModels": "lab:read",
  "educom.v1.OfficeService/ListFiles": "office:read",
  "educom.v1.OfficeService/GetFile": "office:read",
  "educom.v1.OfficeService/ListFileVersions": "office:read",
  "educom.v1.OfficeService/EvaluateSheet": "office:read",
  "educom.v1.OfficeService/ExportFile": "office:read",
  "educom.v1.MailService/ListMail": "mail:read",
  "educom.v1.MailService/GetMail": "mail:read",
  "educom.v1.MailService/ListMailContacts": "mail:read",
  "educom.v1.MailService/SendMail": "mail:write",
  "educom.v1.MailService/SaveMailDraft": "mail:write",
  "educom.v1.MailService/DeleteMailDraft": "mail:write",
  "educom.v1.MailService/MoveMail": "mail:write",
  "educom.v1.MailService/MarkMail": "mail:write",
  "educom.v1.VideoService/ListVideos": "video:read",
  "educom.v1.VideoService/GetVideo": "video:read",
  "educom.v1.VideoService/ListVideoClasses": "video:read",
  "educom.v1.VideoService/GetVideoReport": "video:read",
  "educom.v1.VideoService/AddVideo": "video:write",
  "educom.v1.VideoService/UpdateVideo": "video:write",
  "educom.v1.VideoService/DeleteVideo": "video:write",
  "educom.v1.VideoService/RecordVideoWatch": "video:watch",
  "educom.v1.AiService/GetAiStatus": "ai:use",
  "educom.v1.AiService/ListAiConversations": "ai:use",
  "educom.v1.AiService/GetAiConversation": "ai:use",
  "educom.v1.AiService/AskAi": "ai:use",
  "educom.v1.AiService/DeleteAiConversation": "ai:use",
  "educom.v1.AiService/GetSchoolAiSettings": "ai:settings",
  "educom.v1.AiService/SetSchoolAiSettings": "ai:settings",
  "educom.v1.DeviceService/ListAttendanceDevices": "devices:read",
  "educom.v1.DeviceService/ListDevicePunches": "devices:read",
  "educom.v1.DeviceService/UpdateAttendanceDevice": "devices:write",
  "educom.v1.DeviceService/RemoveAttendanceDevice": "devices:write",
  "educom.v1.LanguageService/ListLanguages": "school:read",
  "educom.v1.LanguageService/SetMyLanguage": "language:write",
  "educom.v1.SiteService/ListSitePages": "site:read",
  "educom.v1.SiteService/GetSitePage": "site:read",
  "educom.v1.SiteService/GetSiteDomain": "site:read",
  "educom.v1.SiteService/CreateSitePage": "site:write",
  "educom.v1.SiteService/SaveSitePage": "site:write",
  "educom.v1.SiteService/PublishSitePage": "site:write",
  "educom.v1.SiteService/DeleteSitePage": "site:write",
  "educom.v1.SiteService/SetSiteDomain": "site:write",
  "educom.v1.SiteService/CheckSiteDomain": "site:write",
  "educom.v1.SiteService/RemoveSiteDomain": "site:write",
  "educom.v1.OfficeService/CreateFile": "office:write",
  "educom.v1.OfficeService/SaveFile": "office:write",
  "educom.v1.OfficeService/ShareFile": "office:write",
  "educom.v1.OfficeService/UnshareFile": "office:write",
  "educom.v1.OfficeService/RestoreFileVersion": "office:write",
  "educom.v1.OfficeService/TrashFile": "office:write",
  "educom.v1.SchoolService/SetSchoolCountry": "settings:write",
  "educom.v1.StudentService/ListStudents": "students:read",
  "educom.v1.StudentService/GetStudent": "students:read",
  "educom.v1.ResultService/ListResults": "results:read",
  "educom.v1.AttendanceService/ListAttendance": "attendance:read",
  "educom.v1.AttendanceService/MarkAttendance": "attendance:write",
  "educom.v1.AttendanceService/OpenQrRegister": "attendance:write",
  "educom.v1.AttendanceService/GetQrRegister": "attendance:read",
  "educom.v1.AttendanceService/CloseQrRegister": "attendance:write",
  "educom.v1.OnlineClassService/ListOnlineClasses": "classes:read",
  "educom.v1.OnlineClassService/ScheduleOnlineClass": "classes:write",
  "educom.v1.OnlineClassService/CancelOnlineClass": "classes:write",
  "educom.v1.OnlineClassService/ListOnlineClassAttendance": "classes:read",
  "educom.v1.TodoService/ListTodos": "todos:read",
  "educom.v1.TodoService/CreateTodo": "todos:write",
  "educom.v1.TodoService/UpdateTodo": "todos:write",
  "educom.v1.TodoService/CompleteTodo": "todos:write",
  "educom.v1.TodoService/DeleteTodo": "todos:write",
  "educom.v1.EventService/ListEvents": "events:read",
  "educom.v1.EventService/CreateEvent": "events:write",
  "educom.v1.EventService/CancelEvent": "events:write",
  "educom.v1.EventService/RsvpEvent": "events:rsvp",
  "educom.v1.NotificationService/ListNotifications": "notifications:read",
  "educom.v1.NotificationService/MarkNotificationsRead": "notifications:write",
  "educom.v1.AdmissionService/ListApplications": "admissions:read",
  "educom.v1.AdmissionService/CreateApplication": "admissions:write",
  "educom.v1.AdmissionService/UpdateApplicationStatus": "admissions:write",
  "educom.v1.AssignmentService/ListAssignments": "assignments:read",
  "educom.v1.AssignmentService/CreateAssignment": "assignments:write",
  "educom.v1.AssignmentService/ListSubmissions": "assignments:read",
  "educom.v1.AssignmentService/MarkSubmission": "assignments:write",
  "educom.v1.LibraryService/ListBooks": "library:read",
  "educom.v1.LibraryService/AddBook": "library:write",
  "educom.v1.LibraryService/ListLoans": "library:read",
  "educom.v1.LibraryService/IssueBook": "library:write",
  "educom.v1.LibraryService/ReturnBook": "library:write",
  "educom.v1.LibraryService/MarkFinePaid": "library:write",
  "educom.v1.HostelService/ListHostels": "hostel:read",
  "educom.v1.HostelService/AddHostel": "hostel:write",
  "educom.v1.HostelService/AddRoom": "hostel:write",
  "educom.v1.HostelService/AllocateBed": "hostel:write",
  "educom.v1.HostelService/CheckInOut": "hostel:write",
  "educom.v1.HostelService/ListIncidents": "hostel:read",
  "educom.v1.HostelService/AddIncident": "hostel:write",
  "educom.v1.TransportService/ListVehicles": "transport:read",
  "educom.v1.TransportService/AddVehicle": "transport:write",
  "educom.v1.TransportService/ListRoutes": "transport:read",
  "educom.v1.TransportService/AddRoute": "transport:write",
  "educom.v1.TransportService/AssignRider": "transport:write",
  "educom.v1.TransportService/LogRide": "transport:write",
  "educom.v1.TransportService/ListRideLogs": "transport:read",
  "educom.v1.InventoryService/ListItems": "inventory:read",
  "educom.v1.InventoryService/AddItem": "inventory:write",
  "educom.v1.InventoryService/ListSuppliers": "inventory:read",
  "educom.v1.InventoryService/AddSupplier": "inventory:write",
  "educom.v1.InventoryService/MoveStock": "inventory:write",
  "educom.v1.InventoryService/ListMovements": "inventory:read",
  "educom.v1.StaffService/ListStaff": "staff:read",
  "educom.v1.StaffService/ListStaffAttendance": "staff:read",
  "educom.v1.StaffService/MarkStaffAttendance": "staff:write",
  "educom.v1.StaffService/ListLeave": "leave:read",
  "educom.v1.StaffService/RequestLeave": "leave:write",
  "educom.v1.StaffService/DecideLeave": "leave:write",
  "educom.v1.ExamService/ListExams": "exams:read",
  "educom.v1.ExamService/GetExam": "exams:read",
  "educom.v1.ExamService/CreateExam": "exams:write",
  "educom.v1.ExamService/AddExamQuestion": "exams:write",
  "educom.v1.ExamService/RemoveExamQuestion": "exams:write",
  "educom.v1.ExamService/SetExamStatus": "exams:write",
  "educom.v1.ExamService/GrantExtraTime": "exams:write",
  "educom.v1.ExamService/MarkAttempt": "exams:write",
  "educom.v1.GradingService/GetMarkSheet": "grades:read",
  "educom.v1.GradingService/SaveMarks": "grades:write",
  "educom.v1.GradingService/PublishMarks": "grades:publish",
  "educom.v1.GradingService/CorrectMark": "grades:publish",
  "educom.v1.ReportCardService/GetReportCard": "reports:read",
  "educom.v1.ReportCardService/EmailReportCards": "reports:send",
  "educom.v1.FeedService/ListPosts": "feed:read",
  "educom.v1.FeedService/CreatePost": "feed:write",
  "educom.v1.FeedService/AddComment": "feed:write",
  "educom.v1.FeedService/ToggleLike": "feed:write",
  "educom.v1.FeedService/ReportContent": "feed:write",
  "educom.v1.FeedService/ModerateContent": "feed:moderate",
  "educom.v1.FeedService/DeletePost": "feed:write",
  "educom.v1.FeedService/SharePost": "feed:write",
  "educom.v1.FeedService/FollowUser": "feed:write",
  "educom.v1.FeedService/ListFollowing": "feed:read",
  "educom.v1.FeedService/ListTrendingTopics": "feed:read",
  "educom.v1.MarketService/ListListings": "market:read",
  "educom.v1.MarketService/CreateListing": "market:write",
  "educom.v1.MarketService/ReviewListing": "market:manage",
  "educom.v1.MarketService/RemoveListing": "market:write",
  "educom.v1.MarketService/ListOrders": "market:read",
  "educom.v1.MarketService/GetMarketSettings": "market:read",
  "educom.v1.MarketService/SaveMarketSettings": "market:manage",
  "educom.v1.MarketService/PromoteListing": "market:buy",
  "educom.v1.MarketService/OfferToSchools": "market:write",
  "educom.v1.MarketService/GetLibrary": "market:read",
  "educom.v1.CourseService/ListCourses": "market:read",
  "educom.v1.CourseService/GetCourse": "market:read",
  "educom.v1.CourseService/CreateCourse": "market:write",
  "educom.v1.CourseService/AddLesson": "market:write",
  "educom.v1.CourseService/SetCourseStatus": "market:write",
  "educom.v1.CourseService/JoinCourse": "market:buy",
  "educom.v1.CourseService/EnrolClass": "market:manage",
  "educom.v1.MarketService/SaveLibraryPlan": "market:write",
  "educom.v1.MarketService/SubscribeLibrary": "market:buy",
  "educom.v1.PollService/ListPolls": "polls:read",
  "educom.v1.PollService/CreatePoll": "polls:write",
  "educom.v1.PollService/CastVote": "polls:vote",
  "educom.v1.PollService/ClosePoll": "polls:write",
  "educom.v1.PollService/CancelPoll": "polls:write",
  "educom.v1.AlumniService/ListAlumni": "alumni:read",
  "educom.v1.AlumniService/SaveAlumnus": "alumni:write",
  "educom.v1.AlumniService/ListTranscriptRequests": "alumni:read",
  "educom.v1.AlumniService/RequestTranscript": "alumni:write",
  "educom.v1.AlumniService/DecideTranscript": "alumni:write",
  "educom.v1.CompetencyService/GetCompetencySheet": "grades:read",
  "educom.v1.CompetencyService/SaveCompetencySheet": "grades:write",
  "educom.v1.CompetencyService/PublishCompetencySheet": "grades:publish",
  "educom.v1.CompetencyService/ReopenCompetencySheet": "grades:publish",
  "educom.v1.CompetencyService/ListProjects": "grades:read",
  "educom.v1.CompetencyService/SaveProject": "grades:write",
  "educom.v1.CompetencyService/RemoveProject": "grades:write",
  "educom.v1.YearService/ListYears": "school:read",
  "educom.v1.YearService/AddYear": "settings:write",
  "educom.v1.YearService/ActivateYear": "settings:write",
  "educom.v1.PrivacyService/ListDataRequests": "privacy:read",
  "educom.v1.PrivacyService/AddDataRequest": "privacy:write",
  "educom.v1.PrivacyService/UpdateDataRequest": "privacy:write",
  "educom.v1.PrivacyService/ListBreaches": "privacy:read",
  "educom.v1.PrivacyService/AddBreach": "privacy:write",
  "educom.v1.PrivacyService/MarkBreach": "privacy:write",
  "educom.v1.PeopleService/ListMembers": "people:read",
  "educom.v1.PeopleService/ListRoles": "people:read",
  "educom.v1.ChatService/ListConversations": "chat:read",
  "educom.v1.OrderService/Buy": "market:buy",
  "educom.v1.OrderService/OrderStep": "market:buy",
  "educom.v1.OrderService/ResolveDispute": "market:manage",
  "educom.v1.OrderService/AppealDecision": "market:buy",
  "educom.v1.OrderService/DecideAppeal": "market:manage",
  "educom.v1.WalletService/ListWallets": "wallet:read",
  "educom.v1.WalletService/ListTopups": "wallet:read",
  "educom.v1.WalletService/RequestTopup": "wallet:write",
  "educom.v1.WalletService/ConfirmTopup": "wallet:write",
  "educom.v1.WalletService/FreezeWallet": "wallet:write",
  "educom.v1.PayrollService/ListPayrollRuns": "payroll:read",
  "educom.v1.PayrollService/GetPayrollRun": "payroll:read",
  "educom.v1.PayrollService/CreatePayrollRun": "payroll:write",
  "educom.v1.PayrollService/AdvancePayrollRun": "payroll:write",
  "educom.v1.BillingService/ListPlatformInvoices": "billing:read",
  "educom.v1.BillingService/ListPlatformPayments": "billing:read",
  "educom.v1.BillingService/PayPlatformInvoice": "billing:write",
  "educom.v1.BillingService/BuySmsCredits": "billing:write",
  "educom.v1.BillingService/CancelSmsOrder": "billing:write",
  "educom.v1.BillingService/GetApiPlan": "billing:read",
  "educom.v1.BillingService/BuyApiPlan": "billing:write",
  "educom.v1.QuestionBankService/ListBankQuestions": "exams:read",
  "educom.v1.QuestionBankService/AddBankQuestion": "exams:write",
  "educom.v1.QuestionBankService/RemoveBankQuestion": "exams:write",
  "educom.v1.QuestionBankService/SaveExamQuestionToBank": "exams:write",
  "educom.v1.QuestionBankService/AddBankQuestionsToExam": "exams:write",
  "educom.v1.NetworkService/GetMyProfile": "network:read",
  "educom.v1.NetworkService/SaveMyProfile": "network:write",
  "educom.v1.NetworkService/SearchProfiles": "network:read",
  "educom.v1.NetworkService/ListConnections": "network:read",
  "educom.v1.NetworkService/RequestConnection": "network:write",
  "educom.v1.NetworkService/AnswerConnection": "network:write",
  "educom.v1.NetworkService/RemoveConnection": "network:write",
  "educom.v1.InsightsService/GetPredictions": "insights:read",
  "educom.v1.InsightsService/GetTeachingInsights": "insights:read",
  "educom.v1.InsightsService/GetResultsCube": "insights:read",
  "educom.v1.UsageService/GetUsage": "analytics:read",
  "educom.v1.UsageService/GetSetupChecklist": "school:read",
  "educom.v1.UsageService/ListHelpArticles": "school:read",
  "educom.v1.FeeService/ListInvoices": "fees:read",
  "educom.v1.FeeService/ListPayments": "fees:read",
  "educom.v1.TimetableService/ListLessons": "timetable:read",
  "educom.v1.AnnouncementService/ListAnnouncements": "announcements:read",
  "educom.v1.AnnouncementService/PostAnnouncement": "announcements:write",
};

export type KeyCall = { ctx: Ctx; keyId: string; scope: ApiScope };
const kCall = createContextKey<KeyCall | null>(null);

/** The checked key and EDUCOM context for this call. Set by keyInterceptor. */
export function callOf(hc: HandlerContext): KeyCall {
  const c = hc.values.get(kCall);
  if (!c) throw new ConnectError("No API key on this call.", Code.Unauthenticated);
  return c;
}

const err = (code: Code, reason: string, message: string) => new ConnectError(message, code, { "educom-error": reason });

function keyFrom(h: Headers) {
  const a = h.get("authorization");
  if (a?.toLowerCase().startsWith("bearer ")) return a.slice(7).trim();
  return h.get("x-api-key")?.trim() || null;
}

async function checkKey(h: Headers, scope: ApiScope): Promise<KeyCall> {
  const key = keyFrom(h);
  if (!key) throw err(Code.Unauthenticated, "missing_api_key", "Send your API key as 'Authorization: Bearer <key>'.");
  const res = await auth.api.verifyApiKey({ body: { key, permissions: toPermissions([scope]) } }).catch(() => null);
  if (!res) throw err(Code.Unauthenticated, "invalid_api_key", "That API key isn't valid.");
  if (!res.valid || !res.key) {
    const code = String(res.error?.code ?? "");
    if (/RATE/i.test(code)) throw err(Code.ResourceExhausted, "rate_limited", "Too many requests for this key. The limit is 120 a minute.");
    const noScope = () => err(Code.PermissionDenied, "missing_scope", `This key doesn't have the '${scope}' scope.`);
    if (/PERMISSION|SCOPE|UNAUTHORIZED_TO/i.test(code) || /permission/i.test(String(res.error?.message))) throw noScope();
    // Better Auth answers "not found" when a real key lacks the asked permission; check the key alone to tell the two apart.
    if (code === "KEY_NOT_FOUND" && (await auth.api.verifyApiKey({ body: { key } }).catch(() => null))?.valid) throw noScope();
    if (/EXPIRED/i.test(code)) throw err(Code.Unauthenticated, "expired_api_key", "This API key has expired.");
    if (/DISABLED/i.test(code)) throw err(Code.Unauthenticated, "revoked_api_key", "This API key has been revoked.");
    throw err(Code.Unauthenticated, "invalid_api_key", "That API key isn't valid.");
  }
  const meta = res.key.metadata as { schoolId?: string; providerId?: string } | null;
  const schoolId = meta?.schoolId;
  if (!schoolId) throw err(Code.PermissionDenied, "no_school", "This key isn't tied to a school. Make keys in EDUCOM under Developer API.");
  if (meta?.providerId) {
    // A provider's key works only while EDUCOM approves the provider and the school keeps it connected (C-EDU-057).
    const [link] = await db.select({ status: s.providers.status }).from(s.providerLinks).innerJoin(s.providers, eq(s.providers.id, s.providerLinks.providerId))
      .where(and(eq(s.providerLinks.apiKeyId, res.key.id), eq(s.providerLinks.schoolId, schoolId), eq(s.providerLinks.providerId, meta.providerId), isNull(s.providerLinks.revokedAt)));
    if (!link) throw err(Code.Unauthenticated, "revoked_api_key", "The school has disconnected this provider.");
    if (link.status !== "approved") throw err(Code.PermissionDenied, "provider_suspended", "EDUCOM has suspended this provider.");
  }
  const ctx = await buildCtx(res.key.referenceId, schoolId, "");
  if (!ctx || ctx.school.id !== schoolId) throw err(Code.PermissionDenied, "owner_no_access", "The person who made this key no longer has access to this school.");
  const need = API_SCOPES[scope].perms;
  if (need.length && !need.some((p) => ctx.perms.has(p))) throw err(Code.PermissionDenied, "owner_lacks_permission", "The person who made this key isn't allowed to do this (their role, a restriction or a switched-off feature).");
  if (!scope.endsWith(":read") && ctx.readOnly) throw err(Code.PermissionDenied, "read_only", ctx.readOnly);
  // The school's API plan sets how many calls its keys may make in a Kampala day (C-EDU-079). Every checked call counts.
  const plan = currentApiPlan(ctx.school.settings.api);
  const daily = (await apiPlansOf())[plan.code].daily;
  const [u] = await db.insert(s.apiUsage).values({ schoolId, day: kampalaDay(), calls: 1 })
    .onConflictDoUpdate({ target: [s.apiUsage.schoolId, s.apiUsage.day], set: { calls: sql`${s.apiUsage.calls} + 1` } }).returning({ calls: s.apiUsage.calls });
  if (u.calls > daily) throw err(Code.ResourceExhausted, "daily_limit", `This school's ${API_PLAN_LABEL[plan.code]} API plan allows ${daily.toLocaleString("en-GB")} calls a day, and today's are used up. The count starts again at midnight Kampala time; a bigger plan can be bought under Billing.`);
  return { ctx, keyId: res.key.id, scope };
}

/**
 * Checks the API key with Better Auth (hash lookup, enabled, expiry, rate limit, scope), builds the same
 * EDUCOM context a signed-in person gets (so roles, strikes and kill switches still apply), maps app
 * errors to Connect codes, and audits writes.
 */
export const keyInterceptor: Interceptor = (next) => async (req) => {
  const scope = METHOD_SCOPES[`${req.service.typeName}/${req.method.name}`];
  if (!scope) throw err(Code.Unimplemented, "unknown_method", "No such method.");
  const call = await checkKey(req.header, scope);
  req.contextValues.set(kCall, call);
  try {
    const res = await runAsApiKey(call.ctx, () => next(req));
    if (!scope.endsWith(":read")) await audit(call.ctx, `api.${scope}`, "api_key", call.keyId, { method: req.method.name });
    return res;
  } catch (e) {
    if (e instanceof ConnectError) throw e;
    if (e instanceof ZodError) throw err(Code.InvalidArgument, "invalid_request", e.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; "));
    if (e instanceof Forbidden) throw err(Code.PermissionDenied, "forbidden", e.message);
    if (e instanceof UserError) throw err(Code.FailedPrecondition, "rejected", e.message);
    console.error(e);
    throw err(Code.Internal, "server_error", "Something went wrong. It has been logged.");
  }
};

export const invalid = (message: string) => err(Code.InvalidArgument, "invalid_request", message);
export const notFound = (message: string) => err(Code.NotFound, "not_found", message);

export function uuid(v: string | undefined, name: string, required = false) {
  if (v == null || v === "") {
    if (required) throw invalid(`${name} is required.`);
    return undefined;
  }
  if (!/^[0-9a-f-]{36}$/i.test(v)) throw invalid(`${name} must be a UUID.`);
  return v;
}

export function page(p?: { limit: number; offset: number }) {
  return { limit: Math.min(100, Math.max(1, p?.limit || 50)), offset: Math.max(0, p?.offset || 0) };
}

export const pageInfo = (p: { limit: number; offset: number }, returned: number, total: number) =>
  ({ limit: p.limit, offset: p.offset, total, hasMore: p.offset + returned < total });
