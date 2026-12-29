import type { Perm } from "@/lib/rbac";

/** systemOnly: System Masters and Admins. platform: any EDUCOM staff (Masters, Admins, Operators), whatever their perms. alsoPlatform: anyone with the perms, plus any EDUCOM staff. */
export type NavItem = { href: string; label: string; perms: Perm[]; systemOnly?: boolean; platform?: boolean; alsoPlatform?: boolean };

/** Pages that belong to a module a school's plan can leave out (C-EDU-032), by the module key in rbac FEATURES. */
export const MODULE_OF: Record<string, string> = {
  "/admissions": "admissions", "/online-classes": "online_classes", "/assignments": "assignments", "/exams": "exams", "/payroll": "payroll",
  "/wallet": "wallets", "/market": "marketplace", "/market/courses": "marketplace", "/announcements": "announcements", "/chat": "chat", "/feed": "feed", "/voting": "voting",
  "/library": "library", "/workspace/links": "links", "/portal": "portal", "/grading": "grading", "/gradebook": "grading", "/gradebook/uneb-pack": "grading", "/gradebook/uneb": "grading",
};
export type NavGroup = { label: string; items: NavItem[] };

/** Staff and students; the same people lib/workspace.ts mayUseWorkspace lets in. */
const OFFICE: Perm[] = ["learning.teach", "learning.study", "hr.self"];

/** The app's pages, grouped the way schools think about them. The sidebar and the phone drawer read this. */
export const NAV_GROUPS: NavGroup[] = [
  { label: "Overview", items: [
    { href: "/platform", label: "Platform console", perms: [], platform: true },
    { href: "/platform/billing", label: "School billing", perms: [], platform: true },
    { href: "/platform/domains", label: "School domains", perms: [], systemOnly: true },
    { href: "/platform/ai", label: "AI workspace switch", perms: [], systemOnly: true },
    { href: "/platform/links", label: "Drive and GitHub keys", perms: [], systemOnly: true },
    { href: "/platform/translations", label: "Translations", perms: [], systemOnly: true },
    { href: "/platform/videos", label: "Video library", perms: [], systemOnly: true },
    { href: "/dashboard", label: "Dashboard", perms: ["students.view", "fees.view", "settings.manage", "hr.self"] },
    { href: "/analytics", label: "Analytics", perms: ["analytics.view"] },
    { href: "/portal", label: "Portal", perms: ["portal"] },
    { href: "/campus", label: "Campus 3D", perms: ["students.view", "portal"] },
    { href: "/todos", label: "To-dos", perms: ["announce.view"] },
    { href: "/help", label: "Help centre", perms: ["announce.view", "portal", "learning.study", "hr.self", "students.view", "settings.manage", "fees.view"] },
  ] },
  { label: "Office", items: [
    { href: "/workspace", label: "All files", perms: OFFICE },
    { href: "/workspace/documents", label: "Documents", perms: OFFICE },
    { href: "/workspace/spreadsheets", label: "Spreadsheets", perms: OFFICE },
    { href: "/workspace/slides", label: "Slides", perms: OFFICE },
    { href: "/workspace/designs", label: "Designs", perms: OFFICE },
    { href: "/workspace/links", label: "Linked accounts", perms: OFFICE },
  ] },
  { label: "Students", items: [
    { href: "/admissions", label: "Admissions", perms: ["admissions.manage"] },
    { href: "/students", label: "Students", perms: ["students.view"] },
    { href: "/students/changes", label: "Details changes", perms: ["students.manage"] },
    { href: "/students/consents", label: "Consents", perms: ["students.manage", "admissions.manage"] },
    { href: "/attendance", label: "Attendance", perms: ["attendance.mark"] },
    { href: "/attendance/qr", label: "QR register", perms: ["attendance.mark"] },
    { href: "/promotion", label: "Promotion", perms: ["promotion.run"] },
    { href: "/alumni", label: "Alumni", perms: ["alumni.manage"] },
  ] },
  { label: "Teaching", items: [
    { href: "/timetable", label: "Timetable", perms: ["timetable.view", "timetable.manage"] },
    { href: "/online-classes", label: "Online classes", perms: ["learning.teach", "learning.study", "portal"] },
    { href: "/assignments", label: "Assignments", perms: ["learning.teach", "learning.study"] },
    { href: "/exams", label: "Exams", perms: ["learning.teach", "learning.study"] },
    { href: "/topics", label: "Topic progress", perms: ["grades.enter", "learning.study", "portal", "settings.manage"] },
    { href: "/lab", label: "Learning lab", perms: ["learning.teach", "learning.study"] },
    { href: "/lab/practice", label: "Subject practice", perms: ["learning.teach", "learning.study"] },
    { href: "/competitions", label: "School competitions", perms: ["learning.teach", "learning.study", "portal"] },
    { href: "/grading", label: "Grading", perms: ["grades.enter"] },
    { href: "/insights", label: "Teaching insights", perms: ["grades.enter"] },
    { href: "/insights/3d", label: "Results in 3D", perms: ["grades.enter", "analytics.view"] },
    { href: "/gradebook", label: "Competency scores", perms: ["grades.enter"] },
    { href: "/gradebook/uneb-pack", label: "UNEB pack", perms: ["grades.publish"] },
    { href: "/gradebook/uneb", label: "UNEB results", perms: ["grades.publish"] },
    { href: "/reports", label: "Report cards", perms: ["students.view"] },
    { href: "/curriculum", label: "Curriculum and subjects", perms: ["settings.manage"] },
    { href: "/website", label: "School website", perms: ["settings.manage"] },
    { href: "/curriculum/topics", label: "Topics and competencies", perms: ["settings.manage", "grades.enter"] },
    { href: "/curriculum/electives", label: "S3 and S4 electives", perms: ["students.view", "students.manage"] },
  ] },
  { label: "Money", items: [
    { href: "/fees", label: "Fees", perms: ["fees.view", "fees.record"] },
    { href: "/fees/reports", label: "Finance reports", perms: ["fees.view"] },
    { href: "/fees/expenses", label: "Expenses", perms: ["fees.view", "fees.manage"] },
    { href: "/fees/refunds", label: "Refunds", perms: ["fees.view", "fees.manage"] },
    { href: "/fees/statements", label: "Financial statements", perms: ["fees.view"] },
    { href: "/fees/tax", label: "Withholding tax", perms: ["fees.view"] },
    { href: "/fees/reconcile", label: "Match a statement", perms: ["fees.manage"] },
    { href: "/fees/payout-account", label: "Payout account", perms: ["settings.manage"] },
    { href: "/payroll", label: "Payroll", perms: ["payroll.manage", "payroll.approve"] },
    { href: "/wallet", label: "Wallet", perms: ["wallet.use", "wallet.manage"] },
    { href: "/market", label: "Marketplace", perms: ["market.use", "market.manage"] },
    { href: "/market/courses", label: "Courses", perms: ["market.use", "market.manage"] },
  ] },
  { label: "Community", items: [
    { href: "/announcements", label: "Announcements", perms: ["announce.view", "announce.send"] },
    { href: "/events", label: "Events calendar", perms: ["announce.view", "announce.send"] },
    { href: "/events/slips", label: "Permission slips", perms: ["announce.send"] },
    { href: "/attendance/devices", label: "Attendance devices", perms: ["settings.manage"] },
    { href: "/screens", label: "Shared screens", perms: ["settings.manage"] },
    { href: "/ai", label: "AI workspace", perms: ["learning.teach", "learning.study", "portal", "settings.manage", "hr.self"] },
    { href: "/videos", label: "Video lessons", perms: ["learning.teach", "learning.study", "portal", "settings.manage"] },
    { href: "/mail", label: "Mail", perms: ["announce.view", "portal", "learning.study", "hr.self"] },
    { href: "/chat", label: "Chat", perms: ["chat.use", "safeguarding.manage"] },
    { href: "/questions", label: "Questions and feedback", perms: ["learning.study", "learning.teach", "portal", "hr.self", "settings.manage", "safeguarding.manage"] },
    { href: "/feed", label: "Community feed", perms: ["feed.use", "feed.manage"] },
    { href: "/network", label: "Professional network", perms: ["hr.self"] },
    { href: "/moderation", label: "Moderation queue", perms: ["feed.manage", "market.manage"] },
    { href: "/voting", label: "Voting", perms: ["polls.vote", "polls.manage"] },
  ] },
  { label: "Operations", items: [
    { href: "/hr", label: "HR and leave", perms: ["hr.manage", "hr.self", "leave.approve"] },
    { href: "/transport", label: "Transport", perms: ["transport.manage"] },
    { href: "/hostel", label: "Hostel", perms: ["hostel.manage"] },
    { href: "/library", label: "Library", perms: ["library.manage", "portal", "hr.self"] },
    { href: "/inventory", label: "Inventory", perms: ["inventory.manage"] },
  ] },
  { label: "Admin", items: [
    { href: "/safeguarding", label: "Safeguarding", perms: ["safeguarding.manage", "safeguarding.flag", "safeguarding.report"] },
    { href: "/users", label: "Users", perms: ["members.manage", "users.discipline"] },
    { href: "/users/new", label: "Add user", perms: ["members.manage", "users.discipline"], alsoPlatform: true },
    { href: "/roles", label: "Roles", perms: ["roles.manage"] },
    { href: "/switches", label: "Safety controls", perms: ["switches.manage", "settings.manage"] },
    { href: "/impersonation", label: "Support sign-in", perms: ["switches.manage"], systemOnly: true },
    { href: "/import", label: "Bulk import", perms: ["import.run"] },
    { href: "/settings", label: "Settings", perms: ["settings.manage"] },
    { href: "/campuses", label: "Campuses and departments", perms: ["settings.manage", "members.manage"] },
    { href: "/billing", label: "Billing", perms: ["settings.manage"] },
    { href: "/privacy", label: "Data protection", perms: ["settings.manage"] },
    { href: "/api-keys", label: "Developer API", perms: ["settings.manage"] },
    { href: "/integrations", label: "Integrations", perms: ["settings.manage"] },
    { href: "/audit", label: "Audit log", perms: ["audit.view"] },
    { href: "/leads", label: "Demo requests & messages", perms: ["switches.manage"], systemOnly: true },
  ] },
];

/** The groups and pages this person may open; empty groups are left out. */
export function navFor(perms: Set<Perm>, systemRole: string | null, planOff: string[] = []): { label: string; items: { href: string; label: string }[] }[] {
  const systemStaff = systemRole === "system_master" || systemRole === "system_admin";
  const off = new Set(planOff);
  const show = (i: NavItem) => !(MODULE_OF[i.href] && off.has(MODULE_OF[i.href]))
    && (i.platform ? !!systemRole : (i.perms.some((p) => perms.has(p)) || (!!i.alsoPlatform && !!systemRole)) && (!i.systemOnly || systemStaff));
  return NAV_GROUPS
    .map((g) => ({ label: g.label, items: g.items.filter(show).map(({ href, label }) => ({ href, label })) }))
    .filter((g) => g.items.length > 0);
}

export const isHere = (path: string, href: string) => path === href || path.startsWith(href + "/");
/** The current page among a menu's items: the closest match wins, so /curriculum/topics doesn't also mark /curriculum. */
export const isCurrent = (path: string, href: string, siblings: { href: string }[]) =>
  isHere(path, href) && !siblings.some((o) => o.href.length > href.length && o.href.startsWith(href + "/") && isHere(path, o.href));
