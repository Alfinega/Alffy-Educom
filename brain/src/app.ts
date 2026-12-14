/**
 * The contract between the website and the EDUCOM apps (Android and desktop) at /api/app/*.
 * The apps keep the last AppSnapshot on the device, so everything in it works with no connection.
 */

/** Header that carries the app's session (Better Auth cookies as "name=value; …"). */
export const APP_SESSION_HEADER = "x-educom-session";

/** Bump when the app's native code changes (new native module, SDK upgrade). Updates only reach apps with the same value. */
export const APP_RUNTIME_VERSION = "1";

export type AppModule = { href: string; label: string; native: "home" | "attendance" | "timetable" | "announcements" | null };
export type AppLesson = { day: number; period: number; time: string; subject: string; room: string | null; stream: string };
export type AppRegister = { streamId: string; label: string; students: { id: string; name: string; studentNo: string }[]; today: Record<string, string> };
export type AppChild = {
  id: string; name: string; studentNo: string; stream: string | null;
  attendancePct: number | null; lastMark: { date: string; status: string } | null; absentDays: string[];
  fees: { number: string; status: string; balance: number; amount: number } | null;
  lessons: AppLesson[]; results: { subject: string; total: string | number | null; grade: string | null }[];
  due: { id: string; title: string; dueAt: string }[]; reportPath: string | null;
};
export type AppAnnouncement = { id: string; title: string; body: string; audience: string; createdAt: string };

export type AppSnapshot = {
  at: string;
  today: string;
  /** 1 = Monday … 5 = Friday, 0 on weekends. */
  weekday: number;
  user: { id: string; name: string; email: string };
  school: { id: string; name: string };
  schools: { id: string; name: string }[];
  roles: string[];
  term: { name: string; year: number | string } | null;
  readOnly: string | null;
  warnings: string[];
  switchedOff: string[];
  mustFinishOnWeb: string | null;
  /** Two-step sign-in (authenticator app). mustSetUp: their role requires it and it isn't on yet. Optional for older servers. */
  twoStep?: { on: boolean; mustSetUp: boolean };
  can: { markAttendance: boolean; sendAnnouncements: boolean };
  modules: { label: string; items: AppModule[] }[];
  summary: { label: string; value: string }[];
  announcements: AppAnnouncement[];
  registers: AppRegister[];
  timetable: AppLesson[];
  children: AppChild[];
  /** Live online classes and those in the next 7 days this person can join. Optional for older servers. */
  onlineClasses?: AppOnlineClass[];
};

export type AppOnlineClass = { id: string; title: string; status: "live" | "scheduled"; startsAt: string; minutes: number; subject: string; audience: string };

export type AttendanceStatus = "present" | "late" | "absent" | "excused";

/** A change made in the app, kept on the device until the server accepts it. */
export type AppOp =
  | { id: string; type: "attendance.mark"; at: string; streamId: string; date: string; rows: { studentId: string; status: AttendanceStatus; note?: string }[] }
  | { id: string; type: "announcement.post"; at: string; title: string; body: string; audience: "all" | "staff" | "parents" | "students" };

export type AppOpResult = { id: string; ok: boolean; message: string };

export type AppSignInResult = { step: "code" | "done"; session: string };

/** First-time two-step sign-in setup in the app (POST two-step/start, two-step/new-key). */
export type AppTwoStepSetup = {
  /** otpauth:// link: opens the authenticator app on this phone. */
  uri: string;
  /** Setup key (Base32) to type or paste into the authenticator app. */
  key: string;
  account: string;
  issuer: string;
  /** QR code rows, "1" = dark module. */
  qr: string[];
  /** Turning it on by choice asks for the password; when the role requires it, the code is enough. */
  needsPassword: boolean;
};
/** POST two-step/confirm { code, password? } */
export type AppTwoStepDone = { ok: true; backupCodes: string[] };

/* ---------- Notifications and sign-in prompts ---------- */

export type AppNotification = { id: string; kind: "sign_in_prompt" | "new_sign_in" | "security" | "approval" | "school" | "system"; title: string; body: string; href: string | null; read: boolean; createdAt: string };
/** Someone passed the password and asks this person's signed-in devices "Is it you?". Tap the number on their screen. */
export type AppSignInPrompt = { id: string; choices: number[]; device: string; ip: string | null; createdAt: string; expiresAt: string };
/** GET notifications */
export type AppNotificationFeed = { items: AppNotification[]; unread: number; prompt: AppSignInPrompt | null };
/** POST prompt/decide { prompt, answer: number | "deny" } */
export type AppPromptDecision = { ok: boolean; message: string };
/** POST prompt/start (with the two-step session from sign-in): the number to show on the signing-in screen. */
export type AppPromptStarted = { id: string; number: number; expiresAt: string; devices: number };
/** POST prompt/status */
export type AppPromptStatus = { status: "none" | "pending" | "approved" | "denied" | "used" | "expired" };
