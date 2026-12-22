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
  { verb: "GET", path: "/events", rpc: "EventService/ListEvents", status: 200, query: ["from", "to"] },
  { verb: "POST", path: "/events", rpc: "EventService/CreateEvent", status: 201 },
  { verb: "POST", path: "/events/{id}/cancel", rpc: "EventService/CancelEvent", status: 200, params: ["id"] },
  { verb: "POST", path: "/events/{id}/rsvp", rpc: "EventService/RsvpEvent", status: 200, params: ["id"] },
  { verb: "GET", path: "/notifications", rpc: "NotificationService/ListNotifications", status: 200, query: ["limit", "unreadOnly"] },
  { verb: "POST", path: "/notifications/read", rpc: "NotificationService/MarkNotificationsRead", status: 200 },
  { verb: "GET", path: "/applications", rpc: "AdmissionService/ListApplications", status: 200, query: ["status", "limit", "offset"] },
  { verb: "POST", path: "/applications", rpc: "AdmissionService/CreateApplication", status: 201 },
  { verb: "POST", path: "/applications/{id}/status", rpc: "AdmissionService/UpdateApplicationStatus", status: 200, params: ["id"] },
  { verb: "GET", path: "/assignments", rpc: "AssignmentService/ListAssignments", status: 200, query: ["classId", "limit", "offset"] },
  { verb: "POST", path: "/assignments", rpc: "AssignmentService/CreateAssignment", status: 201 },
  { verb: "GET", path: "/assignments/{assignmentId}/submissions", rpc: "AssignmentService/ListSubmissions", status: 200, params: ["assignmentId"] },
  { verb: "POST", path: "/submissions/{submissionId}/mark", rpc: "AssignmentService/MarkSubmission", status: 200, params: ["submissionId"] },
  { verb: "GET", path: "/books", rpc: "LibraryService/ListBooks", status: 200, query: ["query", "limit", "offset"] },
  { verb: "POST", path: "/books", rpc: "LibraryService/AddBook", status: 201 },
  { verb: "GET", path: "/loans", rpc: "LibraryService/ListLoans", status: 200, query: ["status", "limit", "offset"] },
  { verb: "POST", path: "/loans", rpc: "LibraryService/IssueBook", status: 201 },
  { verb: "POST", path: "/loans/{loanId}/return", rpc: "LibraryService/ReturnBook", status: 200, params: ["loanId"] },
  { verb: "POST", path: "/loans/{loanId}/fine-paid", rpc: "LibraryService/MarkFinePaid", status: 200, params: ["loanId"] },
  { verb: "GET", path: "/hostels", rpc: "HostelService/ListHostels", status: 200 },
  { verb: "POST", path: "/hostels", rpc: "HostelService/AddHostel", status: 201 },
  { verb: "POST", path: "/hostels/{hostelId}/rooms", rpc: "HostelService/AddRoom", status: 201, params: ["hostelId"] },
  { verb: "POST", path: "/beds", rpc: "HostelService/AllocateBed", status: 201 },
  { verb: "POST", path: "/beds/{allocationId}/check", rpc: "HostelService/CheckInOut", status: 200, params: ["allocationId"] },
  { verb: "GET", path: "/hostel-incidents", rpc: "HostelService/ListIncidents", status: 200, query: ["hostelId", "limit", "offset"] },
  { verb: "POST", path: "/hostel-incidents", rpc: "HostelService/AddIncident", status: 201 },
  { verb: "GET", path: "/vehicles", rpc: "TransportService/ListVehicles", status: 200 },
  { verb: "POST", path: "/vehicles", rpc: "TransportService/AddVehicle", status: 201 },
  { verb: "GET", path: "/routes", rpc: "TransportService/ListRoutes", status: 200 },
  { verb: "POST", path: "/routes", rpc: "TransportService/AddRoute", status: 201 },
  { verb: "POST", path: "/routes/{routeId}/riders", rpc: "TransportService/AssignRider", status: 200, params: ["routeId"] },
  { verb: "POST", path: "/routes/{routeId}/rides", rpc: "TransportService/LogRide", status: 200, params: ["routeId"] },
  { verb: "GET", path: "/rides", rpc: "TransportService/ListRideLogs", status: 200, query: ["date", "routeId"] },
  { verb: "GET", path: "/inventory/items", rpc: "InventoryService/ListItems", status: 200 },
  { verb: "POST", path: "/inventory/items", rpc: "InventoryService/AddItem", status: 201 },
  { verb: "GET", path: "/inventory/suppliers", rpc: "InventoryService/ListSuppliers", status: 200 },
  { verb: "POST", path: "/inventory/suppliers", rpc: "InventoryService/AddSupplier", status: 201 },
  { verb: "POST", path: "/inventory/items/{itemId}/move", rpc: "InventoryService/MoveStock", status: 200, params: ["itemId"] },
  { verb: "GET", path: "/inventory/movements", rpc: "InventoryService/ListMovements", status: 200, query: ["itemId", "limit", "offset"] },
  { verb: "GET", path: "/staff", rpc: "StaffService/ListStaff", status: 200 },
  { verb: "GET", path: "/staff-attendance", rpc: "StaffService/ListStaffAttendance", status: 200, query: ["date"] },
  { verb: "POST", path: "/staff-attendance", rpc: "StaffService/MarkStaffAttendance", status: 200 },
  { verb: "GET", path: "/leave", rpc: "StaffService/ListLeave", status: 200, query: ["status"] },
  { verb: "POST", path: "/leave", rpc: "StaffService/RequestLeave", status: 201 },
  { verb: "POST", path: "/leave/{id}/decide", rpc: "StaffService/DecideLeave", status: 200, params: ["id"] },
  { verb: "GET", path: "/exams", rpc: "ExamService/ListExams", status: 200, query: ["classId", "status", "limit", "offset"] },
  { verb: "POST", path: "/exams", rpc: "ExamService/CreateExam", status: 201 },
  { verb: "GET", path: "/exams/{examId}", rpc: "ExamService/GetExam", status: 200, params: ["examId"] },
  { verb: "POST", path: "/exams/{examId}/questions", rpc: "ExamService/AddExamQuestion", status: 201, params: ["examId"] },
  { verb: "POST", path: "/exams/{examId}/questions/{questionId}/remove", rpc: "ExamService/RemoveExamQuestion", status: 200, params: ["examId", "questionId"] },
  { verb: "POST", path: "/exams/{examId}/status", rpc: "ExamService/SetExamStatus", status: 200, params: ["examId"] },
  { verb: "POST", path: "/exam-attempts/{attemptId}/extra-time", rpc: "ExamService/GrantExtraTime", status: 200, params: ["attemptId"] },
  { verb: "POST", path: "/exam-attempts/{attemptId}/mark", rpc: "ExamService/MarkAttempt", status: 200, params: ["attemptId"] },
  { verb: "GET", path: "/mark-sheets", rpc: "GradingService/GetMarkSheet", status: 200, query: ["termId", "classId", "subjectId"] },
  { verb: "POST", path: "/mark-sheets", rpc: "GradingService/SaveMarks", status: 200 },
  { verb: "POST", path: "/mark-sheets/publish", rpc: "GradingService/PublishMarks", status: 200 },
  { verb: "POST", path: "/marks/{assessmentId}/correct", rpc: "GradingService/CorrectMark", status: 200, params: ["assessmentId"] },
  { verb: "GET", path: "/report-cards", rpc: "ReportCardService/GetReportCard", status: 200, query: ["studentId", "termId"] },
  { verb: "POST", path: "/report-cards/email", rpc: "ReportCardService/EmailReportCards", status: 200 },
  { verb: "GET", path: "/posts", rpc: "FeedService/ListPosts", status: 200, query: ["includeHidden", "followingOnly", "tag", "limit", "offset"] },
  { verb: "POST", path: "/posts", rpc: "FeedService/CreatePost", status: 201 },
  { verb: "POST", path: "/posts/{postId}/comments", rpc: "FeedService/AddComment", status: 201, params: ["postId"] },
  { verb: "POST", path: "/posts/{postId}/like", rpc: "FeedService/ToggleLike", status: 200, params: ["postId"] },
  { verb: "POST", path: "/posts/{postId}/remove", rpc: "FeedService/DeletePost", status: 200, params: ["postId"] },
  { verb: "POST", path: "/posts/{postId}/share", rpc: "FeedService/SharePost", status: 201, params: ["postId"] },
  { verb: "GET", path: "/following", rpc: "FeedService/ListFollowing", status: 200, query: ["limit", "offset"] },
  { verb: "POST", path: "/following", rpc: "FeedService/FollowUser", status: 200 },
  { verb: "GET", path: "/trending-topics", rpc: "FeedService/ListTrendingTopics", status: 200, query: ["top"] },
  { verb: "POST", path: "/content-reports", rpc: "FeedService/ReportContent", status: 201 },
  { verb: "POST", path: "/moderation", rpc: "FeedService/ModerateContent", status: 200 },
  { verb: "GET", path: "/listings", rpc: "MarketService/ListListings", status: 200, query: ["status", "category", "mine", "otherSchools", "limit", "offset"] },
  { verb: "POST", path: "/listings", rpc: "MarketService/CreateListing", status: 201 },
  { verb: "POST", path: "/listings/{listingId}/review", rpc: "MarketService/ReviewListing", status: 200, params: ["listingId"] },
  { verb: "POST", path: "/listings/{listingId}/remove", rpc: "MarketService/RemoveListing", status: 200, params: ["listingId"] },
  { verb: "GET", path: "/orders", rpc: "MarketService/ListOrders", status: 200, query: ["state", "limit", "offset"] },
  { verb: "GET", path: "/market-settings", rpc: "MarketService/GetMarketSettings", status: 200 },
  { verb: "POST", path: "/market-settings", rpc: "MarketService/SaveMarketSettings", status: 200 },
  { verb: "GET", path: "/libraries/{creatorId}", rpc: "MarketService/GetLibrary", status: 200, params: ["creatorId"] },
  { verb: "POST", path: "/library-plan", rpc: "MarketService/SaveLibraryPlan", status: 200 },
  { verb: "POST", path: "/libraries/{creatorId}/subscribe", rpc: "MarketService/SubscribeLibrary", status: 201, params: ["creatorId"] },
  { verb: "POST", path: "/listings/{listingId}/offer-to-schools", rpc: "MarketService/OfferToSchools", status: 200, params: ["listingId"] },
  { verb: "POST", path: "/listings/{listingId}/promote", rpc: "MarketService/PromoteListing", status: 201, params: ["listingId"] },
  { verb: "GET", path: "/polls", rpc: "PollService/ListPolls", status: 200, query: ["state"] },
  { verb: "POST", path: "/polls", rpc: "PollService/CreatePoll", status: 201 },
  { verb: "POST", path: "/polls/{pollId}/vote", rpc: "PollService/CastVote", status: 200, params: ["pollId"] },
  { verb: "POST", path: "/polls/{pollId}/close", rpc: "PollService/ClosePoll", status: 200, params: ["pollId"] },
  { verb: "POST", path: "/polls/{pollId}/cancel", rpc: "PollService/CancelPoll", status: 200, params: ["pollId"] },
  { verb: "GET", path: "/alumni", rpc: "AlumniService/ListAlumni", status: 200, query: ["limit", "offset"] },
  { verb: "POST", path: "/alumni", rpc: "AlumniService/SaveAlumnus", status: 200 },
  { verb: "GET", path: "/transcript-requests", rpc: "AlumniService/ListTranscriptRequests", status: 200, query: ["status"] },
  { verb: "POST", path: "/transcript-requests", rpc: "AlumniService/RequestTranscript", status: 201 },
  { verb: "POST", path: "/transcript-requests/{requestId}/decide", rpc: "AlumniService/DecideTranscript", status: 200, params: ["requestId"] },
  { verb: "GET", path: "/competency-sheets", rpc: "CompetencyService/GetCompetencySheet", status: 200, query: ["termId", "classId", "subjectId"] },
  { verb: "POST", path: "/competency-sheets", rpc: "CompetencyService/SaveCompetencySheet", status: 200 },
  { verb: "POST", path: "/competency-sheets/{sheetId}/publish", rpc: "CompetencyService/PublishCompetencySheet", status: 200, params: ["sheetId"] },
  { verb: "POST", path: "/competency-sheets/{sheetId}/reopen", rpc: "CompetencyService/ReopenCompetencySheet", status: 200, params: ["sheetId"] },
  { verb: "GET", path: "/projects", rpc: "CompetencyService/ListProjects", status: 200, query: ["studentId", "classId", "termId"] },
  { verb: "POST", path: "/projects", rpc: "CompetencyService/SaveProject", status: 200 },
  { verb: "POST", path: "/projects/{id}/remove", rpc: "CompetencyService/RemoveProject", status: 200, params: ["id"] },
  { verb: "GET", path: "/years", rpc: "YearService/ListYears", status: 200 },
  { verb: "POST", path: "/years", rpc: "YearService/AddYear", status: 201 },
  { verb: "POST", path: "/years/{yearId}/activate", rpc: "YearService/ActivateYear", status: 200, params: ["yearId"] },
  { verb: "GET", path: "/data-requests", rpc: "PrivacyService/ListDataRequests", status: 200, query: ["status"] },
  { verb: "POST", path: "/data-requests", rpc: "PrivacyService/AddDataRequest", status: 201 },
  { verb: "POST", path: "/data-requests/{requestId}", rpc: "PrivacyService/UpdateDataRequest", status: 200, params: ["requestId"] },
  { verb: "GET", path: "/data-breaches", rpc: "PrivacyService/ListBreaches", status: 200 },
  { verb: "POST", path: "/data-breaches", rpc: "PrivacyService/AddBreach", status: 201 },
  { verb: "POST", path: "/data-breaches/{breachId}/steps", rpc: "PrivacyService/MarkBreach", status: 200, params: ["breachId"] },
  { verb: "GET", path: "/members", rpc: "PeopleService/ListMembers", status: 200, query: ["role", "limit", "offset"] },
  { verb: "GET", path: "/roles", rpc: "PeopleService/ListRoles", status: 200 },
  { verb: "GET", path: "/conversations", rpc: "ChatService/ListConversations", status: 200 },
  { verb: "POST", path: "/listings/{listingId}/buy", rpc: "OrderService/Buy", status: 201, params: ["listingId"] },
  { verb: "POST", path: "/orders/{orderId}/steps", rpc: "OrderService/OrderStep", status: 200, params: ["orderId"] },
  { verb: "POST", path: "/orders/{orderId}/resolve", rpc: "OrderService/ResolveDispute", status: 200, params: ["orderId"] },
  { verb: "POST", path: "/orders/{orderId}/appeal", rpc: "OrderService/AppealDecision", status: 200, params: ["orderId"] },
  { verb: "POST", path: "/orders/{orderId}/appeal-decision", rpc: "OrderService/DecideAppeal", status: 200, params: ["orderId"] },
  { verb: "GET", path: "/wallets", rpc: "WalletService/ListWallets", status: 200, query: ["limit", "offset"] },
  { verb: "GET", path: "/topups", rpc: "WalletService/ListTopups", status: 200, query: ["status", "limit", "offset"] },
  { verb: "POST", path: "/topups", rpc: "WalletService/RequestTopup", status: 201 },
  { verb: "POST", path: "/topups/{topupId}/confirm", rpc: "WalletService/ConfirmTopup", status: 200, params: ["topupId"] },
  { verb: "POST", path: "/wallets/{walletId}/freeze", rpc: "WalletService/FreezeWallet", status: 200, params: ["walletId"] },
  { verb: "GET", path: "/payroll-runs", rpc: "PayrollService/ListPayrollRuns", status: 200 },
  { verb: "POST", path: "/payroll-runs", rpc: "PayrollService/CreatePayrollRun", status: 201 },
  { verb: "GET", path: "/payroll-runs/{runId}", rpc: "PayrollService/GetPayrollRun", status: 200, params: ["runId"] },
  { verb: "POST", path: "/payroll-runs/{runId}/steps", rpc: "PayrollService/AdvancePayrollRun", status: 200, params: ["runId"] },
  { verb: "GET", path: "/educom-invoices", rpc: "BillingService/ListPlatformInvoices", status: 200 },
  { verb: "GET", path: "/educom-payments", rpc: "BillingService/ListPlatformPayments", status: 200 },
  { verb: "POST", path: "/educom-invoices/{invoiceId}/pay", rpc: "BillingService/PayPlatformInvoice", status: 200, params: ["invoiceId"] },
  { verb: "POST", path: "/sms-credits", rpc: "BillingService/BuySmsCredits", status: 201 },
  { verb: "POST", path: "/sms-credits/{paymentId}/cancel", rpc: "BillingService/CancelSmsOrder", status: 200, params: ["paymentId"] },
  { verb: "GET", path: "/question-bank", rpc: "QuestionBankService/ListBankQuestions", status: 200, query: ["subjectId", "levelId", "kind", "search"] },
  { verb: "POST", path: "/question-bank", rpc: "QuestionBankService/AddBankQuestion", status: 201 },
  { verb: "POST", path: "/question-bank/{questionId}/remove", rpc: "QuestionBankService/RemoveBankQuestion", status: 200, params: ["questionId"] },
  { verb: "POST", path: "/exam-questions/{examQuestionId}/save-to-bank", rpc: "QuestionBankService/SaveExamQuestionToBank", status: 201, params: ["examQuestionId"] },
  { verb: "POST", path: "/exams/{examId}/questions-from-bank", rpc: "QuestionBankService/AddBankQuestionsToExam", status: 200, params: ["examId"] },
  { verb: "GET", path: "/predictions", rpc: "InsightsService/GetPredictions", status: 200, query: ["classId", "subjectId"] },
  { verb: "GET", path: "/teaching-insights", rpc: "InsightsService/GetTeachingInsights", status: 200, query: ["classId"] },
  { verb: "GET", path: "/network/me", rpc: "NetworkService/GetMyProfile", status: 200 },
  { verb: "POST", path: "/network/me", rpc: "NetworkService/SaveMyProfile", status: 200 },
  { verb: "GET", path: "/network/people", rpc: "NetworkService/SearchProfiles", status: 200, query: ["query", "mentorsOnly", "limit", "offset"] },
  { verb: "GET", path: "/network/connections", rpc: "NetworkService/ListConnections", status: 200 },
  { verb: "POST", path: "/network/connections", rpc: "NetworkService/RequestConnection", status: 201 },
  { verb: "POST", path: "/network/connections/{connectionId}/answer", rpc: "NetworkService/AnswerConnection", status: 200, params: ["connectionId"] },
  { verb: "POST", path: "/network/connections/{connectionId}/remove", rpc: "NetworkService/RemoveConnection", status: 200, params: ["connectionId"] },
  { verb: "GET", path: "/usage", rpc: "UsageService/GetUsage", status: 200, query: ["days"] },
  { verb: "GET", path: "/setup-checklist", rpc: "UsageService/GetSetupChecklist", status: 200 },
  { verb: "GET", path: "/help-articles", rpc: "UsageService/ListHelpArticles", status: 200, query: ["search"] },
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
