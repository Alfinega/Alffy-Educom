import type { Perm } from "./rbac";

/** Every key starts with this, so leaked keys are easy to spot in code and logs. */
export const API_KEY_PREFIX = "edu_";

/**
 * Developer API scopes. A key can only do what its scopes allow AND what the person who made it
 * may do in that school right now (role, kill switches, strikes all still apply).
 */
export const API_SCOPES = {
  "school:read": { label: "School profile, years, terms, classes and subjects", perms: [] as Perm[] },
  "students:read": { label: "Student records and enrolment", perms: ["students.view"] as Perm[] },
  "results:read": { label: "Published results", perms: ["grades.enter", "grades.publish"] as Perm[] },
  "attendance:read": { label: "Attendance registers", perms: ["attendance.mark"] as Perm[] },
  "attendance:write": { label: "Mark attendance", perms: ["attendance.mark"] as Perm[] },
  "fees:read": { label: "Invoices and payments", perms: ["fees.view", "fees.manage"] as Perm[] },
  "timetable:read": { label: "Timetable", perms: ["timetable.view", "timetable.manage"] as Perm[] },
  "announcements:read": { label: "Announcements", perms: ["announce.view", "announce.send"] as Perm[] },
  "announcements:write": { label: "Post announcements (in-app only)", perms: ["announce.send"] as Perm[] },
  "classes:read": { label: "Online classes and staff meetings, and who attended", perms: ["learning.teach"] as Perm[] },
  "classes:write": { label: "Schedule and cancel online classes and staff meetings", perms: ["learning.teach"] as Perm[] },
  "todos:read": { label: "The key owner's to-dos", perms: ["announce.view"] as Perm[] },
  "todos:write": { label: "Add, change and tick off the key owner's to-dos", perms: ["announce.view"] as Perm[] },
  "events:read": { label: "The events calendar", perms: ["announce.view", "announce.send"] as Perm[] },
  "events:write": { label: "Add and cancel events", perms: ["announce.send"] as Perm[] },
  "events:rsvp": { label: "Answer whether the key owner will come to events", perms: ["announce.view", "announce.send"] as Perm[] },
  "notifications:read": { label: "The key owner's notifications", perms: [] as Perm[] },
  "notifications:write": { label: "Mark the key owner's notifications read", perms: [] as Perm[] },
  "admissions:read": { label: "Applications from new students", perms: ["admissions.manage"] as Perm[] },
  "admissions:write": { label: "Add applications and move them on", perms: ["admissions.manage"] as Perm[] },
  "assignments:read": { label: "Assignments and handed-in work", perms: ["learning.teach"] as Perm[] },
  "assignments:write": { label: "Set assignments and mark work", perms: ["learning.teach"] as Perm[] },
  "library:read": { label: "Library books and loans", perms: ["library.manage"] as Perm[] },
  "library:write": { label: "Add books, lend and take back copies, fines", perms: ["library.manage"] as Perm[] },
  "hostel:read": { label: "Hostels, rooms, beds and incidents", perms: ["hostel.manage"] as Perm[] },
  "hostel:write": { label: "Add hostels and rooms, give beds, check in and out, log incidents", perms: ["hostel.manage"] as Perm[] },
  "transport:read": { label: "Vehicles, routes, riders and boarding records", perms: ["transport.manage"] as Perm[] },
  "transport:write": { label: "Add vehicles and routes, assign riders, log boarding", perms: ["transport.manage"] as Perm[] },
  "inventory:read": { label: "Store items, suppliers and stock movements", perms: ["inventory.manage"] as Perm[] },
  "inventory:write": { label: "Add items and suppliers, move stock", perms: ["inventory.manage"] as Perm[] },
  "staff:read": { label: "Staff records and staff attendance", perms: ["hr.manage"] as Perm[] },
  "staff:write": { label: "Mark staff attendance", perms: ["hr.manage"] as Perm[] },
  "leave:read": { label: "Leave requests the key's owner may see", perms: ["hr.self", "leave.approve"] as Perm[] },
  "leave:write": { label: "Ask for leave for the key's owner, and decide requests they may decide", perms: ["hr.self", "leave.approve"] as Perm[] },
  "exams:read": { label: "Online exams the key's owner teaches, with questions and attempts", perms: ["learning.teach"] as Perm[] },
  "exams:write": { label: "Set, schedule, mark and release online exams", perms: ["learning.teach"] as Perm[] },
  "grades:read": { label: "Mark sheets at every stage (drafts included) for classes the key's owner teaches", perms: ["grades.enter"] as Perm[] },
  "grades:write": { label: "Enter, save and submit marks", perms: ["grades.enter"] as Perm[] },
  "grades:publish": { label: "Publish submitted marks and correct published ones", perms: ["grades.publish", "grades.correct"] as Perm[] },
  "reports:read": { label: "Report cards from published results", perms: ["students.view"] as Perm[] },
  "reports:send": { label: "Email report cards to guardians", perms: ["grades.publish"] as Perm[] },
  "feed:read": { label: "Read the school feed as the key's owner sees it", perms: ["feed.use", "feed.manage"] as Perm[] },
  "feed:write": { label: "Post, comment, like, share, follow, report and remove the key owner's posts", perms: ["feed.use"] as Perm[] },
  "feed:moderate": { label: "Hide and restore posts and comments", perms: ["feed.manage"] as Perm[] },
  "market:read": { label: "Marketplace listings, libraries, courses and the key owner's orders (all orders for managers)", perms: ["market.use", "market.manage"] as Perm[] },
  "market:write": { label: "List items, run the key owner's library and courses (no buying or refunds)", perms: ["market.use"] as Perm[] },
  "market:manage": { label: "Review students' listings, take listings down, decide appeals and set promotion prices", perms: ["market.manage"] as Perm[] },
  "polls:read": { label: "Polls and elections, with totals where results may be shown", perms: ["polls.vote", "polls.manage"] as Perm[] },
  "polls:vote": { label: "Cast the key owner's vote", perms: ["polls.vote"] as Perm[] },
  "polls:write": { label: "Set up, close and cancel polls and elections", perms: ["polls.manage"] as Perm[] },
  "alumni:read": { label: "Graduates' records and transcript requests", perms: ["alumni.manage"] as Perm[] },
  "alumni:write": { label: "Update graduates' records and log or decide transcript requests", perms: ["alumni.manage"] as Perm[] },
  "settings:write": { label: "Add school years, change the current year, set grade scales by class, and set the country and currency before any money is recorded", perms: ["settings.manage"] as Perm[] },
  "privacy:read": { label: "The register of data requests and data breaches", perms: ["settings.manage"] as Perm[] },
  "privacy:write": { label: "Record and update data requests and data breaches", perms: ["settings.manage"] as Perm[] },
  "people:read": { label: "The school's accounts, their roles and restrictions, and custom roles (no changes)", perms: ["members.manage", "users.discipline", "roles.manage"] as Perm[] },
  "chat:read": { label: "The key owner's conversations: names, members and unread state, never message text", perms: ["chat.use"] as Perm[] },
  "market:buy": { label: "Buy with the key owner's wallet (items, libraries, courses), pay to promote their listings and take steps on their orders (moves money)", perms: ["market.use"] as Perm[] },
  "wallet:read": { label: "Wallet balances and top-ups (every wallet for the bursar)", perms: ["wallet.use", "wallet.manage"] as Perm[] },
  "wallet:write": { label: "Ask for top-ups, confirm them as the bursar, and freeze wallets (moves money)", perms: ["wallet.use", "wallet.manage"] as Perm[] },
  "payroll:read": { label: "Payroll runs and payslips, without bank or phone numbers", perms: ["payroll.manage", "payroll.approve"] as Perm[] },
  "payroll:write": { label: "Create, recalculate, approve and mark payroll paid (moves money)", perms: ["payroll.manage", "payroll.approve"] as Perm[] },
  "billing:read": { label: "The school's EDUCOM invoices, payments and API plan", perms: ["settings.manage"] as Perm[] },
  "billing:write": { label: "Pay EDUCOM invoices, buy SMS credits and API plans (moves money)", perms: ["settings.manage"] as Perm[] },
  "network:read": { label: "The key owner's professional profile, connections and the staff network directory", perms: ["hr.self"] as Perm[] },
  "network:write": { label: "Edit the key owner's professional profile and manage their connections", perms: ["hr.self"] as Perm[] },
  "insights:read": { label: "Predicted scores and teaching insights for classes the key's owner teaches", perms: ["grades.enter"] as Perm[] },
  "analytics:read": { label: "How the school uses EDUCOM: active people by role and changes by area", perms: ["analytics.view"] as Perm[] },
  "lab:read": { label: "Learning lab games the key's owner hosted or played, simulations and simulation activities", perms: ["learning.teach", "learning.study"] as Perm[] },
  "office:read": { label: "The key owner's office files (documents, spreadsheets, slides) and those shared with them", perms: ["learning.teach", "learning.study", "hr.self"] as Perm[] },
  "office:write": { label: "Create, edit, share and bin the key owner's office files", perms: ["learning.teach", "learning.study", "hr.self"] as Perm[] },
  "mail:read": { label: "The key owner's school mail and who they may write to", perms: ["announce.view", "portal", "learning.study", "hr.self"] as Perm[] },
  "mail:write": { label: "Send, draft, move and mark the key owner's school mail", perms: ["announce.view", "portal", "learning.study", "hr.self"] as Perm[] },
  "video:read": { label: "Video lessons the key owner can see, and who watched the ones they teach", perms: ["learning.teach", "learning.study", "portal", "settings.manage"] as Perm[] },
  "video:write": { label: "Add, change and delete the key owner's video lessons", perms: ["learning.teach", "settings.manage"] as Perm[] },
  "video:watch": { label: "Record how far the key owner watched a video", perms: ["learning.teach", "learning.study", "portal", "settings.manage"] as Perm[] },
  "consents:read": { label: "Parents' consent answers for each learner, who gave them and when, and the questions to ask", perms: ["students.manage", "admissions.manage", "portal"] as Perm[] },
  "consents:write": { label: "Write down the consent answers a parent gave the school on paper or in person", perms: ["students.manage", "admissions.manage"] as Perm[] },
  "consents:confirm": { label: "Answer and confirm the consent questions for the key owner's own children", perms: ["portal"] as Perm[] },
  "links:read": { label: "The key owner's linked Google Drive and GitHub accounts, and the files EDUCOM may see there", perms: ["learning.teach", "learning.study", "hr.self"] as Perm[] },
  "links:write": { label: "Open files from, save files to and unlink the key owner's Google Drive and GitHub", perms: ["learning.teach", "learning.study", "hr.self"] as Perm[] },
  "links:settings": { label: "See and change who at the school may link Google Drive and GitHub", perms: ["settings.manage"] as Perm[] },
  "ai:use": { label: "Ask the AI workspace as the key owner and read their AI conversations", perms: ["learning.teach", "learning.study", "portal", "settings.manage", "hr.self"] as Perm[] },
  "ai:settings": { label: "See and change who at the school can use the AI workspace", perms: ["settings.manage"] as Perm[] },
  "devices:read": { label: "Attendance devices and their readings", perms: ["settings.manage"] as Perm[] },
  "devices:write": { label: "Change or remove attendance devices (not add them or make tokens)", perms: ["settings.manage"] as Perm[] },
  "screens:read": { label: "Shared screens, where they are showing and what they show", perms: ["settings.manage"] as Perm[] },
  "screens:write": { label: "Change shared screens, turn them off and sign a browser out (not add them or make codes)", perms: ["settings.manage"] as Perm[] },
  "language:write": { label: "Set the key owner's language for EDUCOM's screens", perms: [] as Perm[] },
  "site:read": { label: "The school website's pages and its own domain's status", perms: ["settings.manage"] as Perm[] },
  "site:write": { label: "Create, edit, publish and delete school website pages; set and check the school's own domain", perms: ["settings.manage"] as Perm[] },
  "competitions:read": { label: "School competitions, their stages and the entries the key's owner may see", perms: ["learning.teach", "learning.study", "portal"] as Perm[] },
  "competitions:write": { label: "Add competitions, choose the team and write results", perms: ["learning.teach"] as Perm[] },
  "topics:read": { label: "Topics covered in class, for the classes and learners the key's owner may see", perms: ["grades.enter", "learning.study", "portal", "settings.manage"] as Perm[] },
  "topics:write": { label: "Record what a lesson covered, for classes and subjects the key's owner teaches", perms: ["grades.enter"] as Perm[] },
  "questions:read": { label: "Questions, session requests and feedback the key owner sent or was sent", perms: ["learning.study", "learning.teach", "portal", "hr.self", "settings.manage"] as Perm[] },
  "questions:write": { label: "Ask, answer, set a session time and close as the key owner", perms: ["learning.study", "learning.teach", "portal", "hr.self", "settings.manage"] as Perm[] },
  "lab:write": { label: "Host, join and play learning lab games; set and answer simulation activities", perms: ["learning.teach", "learning.study"] as Perm[] },
} as const;

export type ApiScope = keyof typeof API_SCOPES;
export const SCOPE_IDS = Object.keys(API_SCOPES) as ApiScope[];

/** Better Auth stores key permissions as { resource: [actions] }. */
export function toPermissions(scopes: ApiScope[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const sc of scopes) {
    const [res, act] = sc.split(":");
    (out[res] ??= []).push(act);
  }
  return out;
}

export function fromPermissions(p: Record<string, string[]> | null | undefined): ApiScope[] {
  if (!p) return [];
  return Object.entries(p).flatMap(([res, acts]) => acts.map((a) => `${res}:${a}`)).filter((x): x is ApiScope => x in API_SCOPES);
}
