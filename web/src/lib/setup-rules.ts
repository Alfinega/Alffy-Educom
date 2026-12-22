/* The school setup checklist (C-EDU-070), pure so it can be tested. Each step is done when the school's own data shows it. */

export type SetupCounts = {
  hasContact: boolean; years: number; activeYear: boolean; classes: number; subjects: number; staff: number;
  teachingAssignments: number; students: number; feeItems: number; timetableSlots: number; guardians: number;
};
export type SetupStep = { key: string; title: string; why: string; href: string; done: boolean };

export function setupSteps(c: SetupCounts): SetupStep[] {
  return [
    { key: "profile", title: "Add the school's address and phone", why: "They appear on report cards, receipts and letters.", href: "/settings", done: c.hasContact },
    { key: "year", title: "Set up the school year and its terms", why: "Marks, fees and attendance are kept per term.", href: "/settings", done: c.years > 0 && c.activeYear },
    { key: "classes", title: "Check the classes", why: "Students are enrolled into classes, and timetables are built per class.", href: "/settings", done: c.classes > 0 },
    { key: "subjects", title: "Choose the subjects you teach", why: "Mark sheets, exams and report cards follow the subjects.", href: "/curriculum", done: c.subjects > 0 },
    { key: "staff", title: "Add your teachers and staff", why: "Each person gets their own login and sees only their work.", href: "/users/new", done: c.staff > 0 },
    { key: "teaching", title: "Say who teaches which class and subject", why: "Teachers then see their classes, mark sheets and insights.", href: "/timetable", done: c.teachingAssignments > 0 },
    { key: "students", title: "Add or import your students", why: "Each student gets a login, and their records start here.", href: "/import", done: c.students > 0 },
    { key: "guardians", title: "Link parents and guardians", why: "Parents then get the portal, notices and report cards.", href: "/students", done: c.guardians > 0 },
    { key: "fees", title: "Set this term's fees", why: "Invoices, receipts and balances come from the fee list.", href: "/fees", done: c.feeItems > 0 },
    { key: "timetable", title: "Build the timetable", why: "Lessons, to-dos and attendance follow the timetable.", href: "/timetable", done: c.timetableSlots > 0 },
  ];
}

export const progress = (steps: SetupStep[]) => ({ done: steps.filter((x) => x.done).length, total: steps.length, next: steps.find((x) => !x.done) ?? null });

/* Usage analytics (C-EDU-070): which part of EDUCOM an audit action belongs to. */
const AREAS: [string, string][] = [
  ["grades", "Marks and grading"], ["competency", "Marks and grading"], ["exam", "Exams"], ["bank", "Exams"], ["assignment", "Assignments"], ["submission", "Assignments"],
  ["attendance", "Attendance"], ["qr", "Attendance"], ["fees", "Fees"], ["payment", "Fees"], ["invoice", "Fees"], ["wallet", "Wallets and marketplace"], ["market", "Wallets and marketplace"],
  ["feed", "Feed"], ["content", "Feed"], ["chat", "Chat"], ["announce", "Announcements"], ["notify", "Announcements"], ["event", "Events"], ["poll", "Voting"], ["election", "Voting"],
  ["student", "Students"], ["enrol", "Students"], ["admission", "Admissions"], ["import", "Students"], ["library", "Library"], ["hostel", "Hostel"], ["transport", "Transport"],
  ["inventory", "Inventory"], ["hr", "HR and leave"], ["leave", "HR and leave"], ["payroll", "Payroll"], ["timetable", "Timetable"], ["todo", "To-dos"], ["online", "Online classes"],
  ["auth", "Signing in"], ["account", "Signing in"], ["session", "Signing in"], ["billing", "EDUCOM billing"], ["payout", "Fees"], ["reports", "Report cards"],
  ["slip", "Events"], ["profile_change", "Students"], ["project", "Marks and grading"], ["promotion", "Students"], ["campus", "Settings"], ["webhook", "Developer API"], ["years", "Settings"], ["transcript", "Alumni"],
  ["api", "Developer API"], ["privacy", "Data protection"], ["safeguarding", "Safeguarding"], ["settings", "Settings"], ["users", "Users"], ["roles", "Users"], ["alumni", "Alumni"],
];
export function areaOf(action: string): string {
  const head = action.split(".")[0].toLowerCase();
  return AREAS.find(([k]) => head.startsWith(k))?.[1] ?? "Other";
}
/** Adds counts up by area, biggest first. */
export function byArea(rows: { action: string; n: number }[]) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(areaOf(r.action), (m.get(areaOf(r.action)) ?? 0) + r.n);
  return [...m].map(([area, n]) => ({ area, n })).sort((a, b) => b.n - a.n || a.area.localeCompare(b.area));
}
