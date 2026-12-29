export const PERMS = [
  "admissions.manage", "students.manage", "students.view", "students.private", "students.health",
  "grades.enter", "grades.publish", "grades.correct", "promotion.run",
  "fees.manage", "fees.record", "fees.view",
  "settings.manage", "members.manage", "audit.view", "portal",
  "attendance.mark", "timetable.view", "timetable.manage", "announce.send", "announce.view",
  "hr.manage", "hr.self", "leave.approve", "payroll.manage", "payroll.approve",
  "transport.manage", "hostel.manage", "library.manage", "inventory.manage", "alumni.manage",
  "users.discipline", "roles.manage", "switches.manage",
  "safeguarding.flag", "safeguarding.report", "safeguarding.manage",
  "learning.teach", "learning.study", "import.run",
  "wallet.use", "wallet.manage", "market.use", "market.manage", "chat.use", "feed.use", "feed.manage",
  "analytics.view", "polls.manage", "polls.vote",
] as const;
export type Perm = (typeof PERMS)[number];

export type Role = "institution_admin" | "hod" | "staff" | "student" | "parent";
export type SystemRole = "system_master" | "system_admin" | "system_operator" | null;
export type MembershipLike = { role: Role; department: string | null; attributes: { finance?: boolean; safeguardingLead?: boolean } };

/** Staff in these departments run the matching module (e.g. a librarian is Staff in "Library"). */
const DEPT_PERMS: Record<string, Perm[]> = {
  Library: ["library.manage"], Transport: ["transport.manage"], Boarding: ["hostel.manage"], Stores: ["inventory.manage"],
  Finance: ["payroll.manage", "inventory.manage"], HR: ["hr.manage"],
  // C-EDU-052: the sick bay reads and updates students' medical records.
  Health: ["students.health"],
};

const COMMUNITY: Perm[] = ["wallet.use", "market.use", "chat.use", "feed.use", "polls.vote"];

const isFinance = (m: MembershipLike) => m.department === "Finance" || !!m.attributes.finance;

/** Permissions a membership grants in its school. Scope (department, class) is checked separately. */
export function permsFor(memberships: MembershipLike[], systemRole: SystemRole): Set<Perm> {
  const p = new Set<Perm>();
  if (systemRole === "system_master" || systemRole === "system_admin") PERMS.forEach((x) => x !== "portal" && x !== "safeguarding.report" && x !== "learning.study" && p.add(x));
  if (systemRole === "system_operator") p.add("audit.view");
  for (const m of memberships) {
    switch (m.role) {
      case "institution_admin":
        PERMS.forEach((x) => x !== "portal" && x !== "safeguarding.report" && x !== "learning.study" && p.add(x));
        break;
      case "hod":
        ["students.view", "grades.enter", "grades.publish", "grades.correct", "attendance.mark", "timetable.view", "announce.send", "announce.view"].forEach((x) => p.add(x as Perm));
        // Decision 9: a Finance HOD (bursar) gets the full finance module except provider settings.
        if (isFinance(m)) ["fees.manage", "fees.record", "fees.view"].forEach((x) => p.add(x as Perm));
        ["hr.self", "leave.approve", "users.discipline", "safeguarding.flag", "learning.teach", "analytics.view"].forEach((x) => p.add(x as Perm));
        COMMUNITY.forEach((x) => p.add(x));
        if (isFinance(m)) p.add("wallet.manage");
        if (m.attributes.safeguardingLead) p.add("safeguarding.manage");
        (DEPT_PERMS[m.department ?? ""] ?? []).forEach((x) => p.add(x));
        break;
      case "staff":
        ["students.view", "grades.enter", "attendance.mark", "timetable.view", "announce.view"].forEach((x) => p.add(x as Perm));
        if (isFinance(m)) ["fees.record", "fees.view"].forEach((x) => p.add(x as Perm));
        p.add("hr.self");
        p.add("safeguarding.flag"); // Child Safety Override: any teacher or above can flag
        p.add("learning.teach"); // scope (own classes) is checked per stream and subject
        COMMUNITY.forEach((x) => p.add(x));
        if (isFinance(m)) p.add("wallet.manage"); // the bursar's office takes cash top-ups
        if (m.attributes.safeguardingLead) p.add("safeguarding.manage");
        (DEPT_PERMS[m.department ?? ""] ?? []).filter((x) => x !== "payroll.manage").forEach((x) => p.add(x));
        break;
      case "student":
      case "parent":
        p.add("portal");
        p.add("announce.view");
        p.add("safeguarding.report"); // "report a concern"
        if (m.role === "student") p.add("learning.study");
        COMMUNITY.forEach((x) => p.add(x)); // who they can reach is scoped in chat and market rules
        break;
    }
  }
  return p;
}

export const ROLE_LABEL: Record<Role, string> = {
  institution_admin: "Institution Admin",
  hod: "Head of Department",
  staff: "Staff",
  student: "Student",
  parent: "Parent / Guardian",
};

/** Authority rank. Nobody can sanction an account at their own rank or above (decision 8). */
export const RANK: Record<Role | NonNullable<SystemRole>, number> = {
  system_master: 100, system_admin: 90, system_operator: 80, institution_admin: 50, hod: 40, staff: 30, parent: 20, student: 10,
};
export function rankOf(memberships: { role: Role }[], systemRole: SystemRole): number {
  return Math.max(0, systemRole ? RANK[systemRole] : 0, ...memberships.map((m) => RANK[m.role]));
}

/** Perms a custom role may grant. Anything that changes who can do what stays with the built-in Institution Admin. */
export const PERM_GROUPS: { group: string; perms: { perm: Perm; label: string }[] }[] = [
  { group: "General & System", perms: [{ perm: "announce.send", label: "Send announcements" }, { perm: "audit.view", label: "Read the audit log" }, { perm: "market.manage", label: "Review marketplace listings and disputes" }, { perm: "feed.manage", label: "Moderate the community feed" }, { perm: "analytics.view", label: "See school analytics" }, { perm: "polls.manage", label: "Run polls and elections" }] },
  { group: "Student Information", perms: [{ perm: "students.view", label: "View students" }, { perm: "students.manage", label: "Edit students" }, { perm: "students.private", label: "See and edit private biodata (family, home, religion, IDs)" }, { perm: "students.health", label: "See and edit medical records" }, { perm: "admissions.manage", label: "Run admissions" }, { perm: "import.run", label: "Bulk import from CSV" }, { perm: "attendance.mark", label: "Mark attendance" }, { perm: "alumni.manage", label: "Manage alumni" }, { perm: "safeguarding.flag", label: "Flag a safeguarding concern" }] },
  { group: "Academics", perms: [{ perm: "timetable.view", label: "View timetable" }, { perm: "timetable.manage", label: "Edit timetable" }, { perm: "promotion.run", label: "Run promotion" }] },
  { group: "HR & Staff", perms: [{ perm: "hr.manage", label: "Manage staff records" }, { perm: "leave.approve", label: "Approve leave" }, { perm: "payroll.manage", label: "Prepare payroll" }, { perm: "payroll.approve", label: "Approve payroll" }] },
  { group: "Examinations", perms: [{ perm: "grades.enter", label: "Enter marks" }, { perm: "grades.publish", label: "Publish results" }, { perm: "grades.correct", label: "Correct published grades" }, { perm: "learning.teach", label: "Set assignments and e-exams" }] },
  { group: "Finance", perms: [{ perm: "fees.view", label: "View fees" }, { perm: "fees.record", label: "Record payments" }, { perm: "fees.manage", label: "Set fees and invoices" }, { perm: "wallet.manage", label: "Take wallet top-ups and freeze wallets" }] },
  { group: "Facilities", perms: [{ perm: "transport.manage", label: "Transport" }, { perm: "hostel.manage", label: "Hostel" }, { perm: "library.manage", label: "Library" }, { perm: "inventory.manage", label: "Inventory" }] },
];
export const GRANTABLE = new Set<Perm>(PERM_GROUPS.flatMap((g) => g.perms.map((p) => p.perm)));

/** Features that can be switched off (kill switch level 3) or restricted for one user (strike 2), and the perms they remove. */
export const FEATURES: Record<string, { label: string; perms: Perm[] }> = {
  payments: { label: "Fee payments", perms: ["fees.record"] },
  sms: { label: "SMS sending", perms: [] },
  ai: { label: "AI workspace", perms: [] },
  links: { label: "Google Drive and GitHub links", perms: [] },
  devices: { label: "Attendance devices", perms: [] },
  email: { label: "Email sending", perms: [] },
  announcements: { label: "Announcements", perms: ["announce.send"] },
  grading: { label: "Grade entry and publishing", perms: ["grades.enter", "grades.publish", "grades.correct"] },
  admissions: { label: "Admissions", perms: ["admissions.manage"] },
  portal: { label: "Parent and student portal", perms: ["portal"] },
  assignments: { label: "Assignments", perms: [] },
  exams: { label: "E-exams", perms: [] },
  payroll: { label: "Payroll", perms: ["payroll.manage", "payroll.approve"] },
  library: { label: "Library", perms: ["library.manage"] },
  wallets: { label: "Wallets", perms: ["wallet.use"] },
  marketplace: { label: "Marketplace", perms: ["market.use"] },
  chat: { label: "Chat", perms: ["chat.use"] },
  feed: { label: "Community feed", perms: ["feed.use"] },
  voting: { label: "Polls and elections", perms: ["polls.vote"] },
  online_classes: { label: "Online classes", perms: [] },
  shared_screens: { label: "Shared screens", perms: [] },
};

export const STRIKES: Record<number, string> = {
  1: "Warning", 2: "Restrict features", 3: "Suspend (read-only)", 4: "Lock account", 5: "Terminate",
};
