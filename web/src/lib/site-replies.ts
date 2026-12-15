import "server-only";
import { escapeHtml } from "./mail";

/**
 * Builds the automatic reply to a demo request from what the sender actually wrote:
 * their role, school size and the words in their message. Plain rules, no AI,
 * so the reply is predictable and never promises anything EDUCOM can't do.
 */
export type DemoRequest = { name: string; school: string; role?: string | null; students?: number | null; message?: string | null; phone?: string | null };

const ROLE_LINES: Record<string, string> = {
  "Head teacher": "As head teacher you'll want the whole-school view first, so we'll open with the dashboard: attendance, results and fee collection on one screen, and approvals waiting for you.",
  "Director or owner": "As a director you'll care most about money and oversight, so we'll show fee collection, the escrow ledger that keeps every shilling traceable, and how you can follow more than one school from a single login.",
  "Bursar": "Since you run the money, we'll start where bursars save time first: fees with mobile money (MTN MoMo and Airtel Money), automatic receipts and balances parents can see for themselves.",
  "Deputy or director of studies": "For a director of studies the heart of it is academics, so we'll walk through timetables, marks entry, report cards and how grade corrections are approved.",
  "Teacher": "For teachers we'll keep it practical: taking attendance in seconds, entering marks, setting assignments and running a live online lesson with the whiteboard.",
};

const TOPICS: { test: RegExp; line: string }[] = [
  { test: /\b(board|boarding|hostel|dorm|dormitor)/i, line: "You mentioned boarding: EDUCOM has hostel management built in, from rooms and beds to the matron's view." },
  { test: /\b(campus|campuses|branch|branches|schools)\b/i, line: "Running more than one campus is fine: one login covers several schools, each with its own classes, fees and staff." },
  { test: /\b(spreadsheets?|excel|csv|paper|manual|exercise books?)\b/i, line: "Moving off spreadsheets or paper is easier than it sounds: we can bring your learners in from a spreadsheet in one import." },
  { test: /\b(fees?|momo|mobile money|airtel|mtn|payments?)\b/i, line: "On fees, parents can pay by mobile money and the school sees it straight away, with every payment held in a clear ledger." },
  { test: /\b(report|reports|results|marks|grades|exam|exams|uneb)\b/i, line: "For results, marks go in once and report cards come out ready to print or share, with exams that can also be done online." },
  { test: /\b(attendance|register|absent)\b/i, line: "Attendance takes seconds per class, and parents can be told the same day when a learner is missing." },
  { test: /\b(transport|bus|buses|van)\b/i, line: "Transport is covered too: routes, vehicles and which learners ride which bus." },
  { test: /\b(payroll|salary|salaries|staff|hr|paye|nssf)\b/i, line: "For staff, EDUCOM handles HR, leave and payroll with PAYE and NSSF worked out for you." },
  { test: /\b(online|virtual|zoom|lesson|lessons|remote|e-?learning)\b/i, line: "Live online lessons run inside EDUCOM, with video, screen sharing and a shared whiteboard, so there's no separate app to buy." },
  { test: /\b(internet|offline|network|connection|power|data)\b/i, line: "Patchy internet is expected: the EDUCOM apps keep working offline and catch up when the connection comes back." },
  { test: /\b(parent|parents)\b/i, line: "Parents get their own portal and app to follow results, attendance and fees." },
  { test: /\b(library|books)\b/i, line: "The library module tracks books, loans and returns." },
  { test: /\b(price|pricing|cost|how much|budget|afford)\b/i, line: "On price, we bill per term in UGX, in step with when fees come in, and we'll go through the numbers for your school on the call." },
];

function sizeLine(n: number | null | undefined) {
  if (!n) return null;
  if (n < 300) return `With about ${n.toLocaleString("en-UG")} pupils getting started is quick, and we'll help your team set up classes and fees.`;
  if (n < 1500) return `For a school of about ${n.toLocaleString("en-UG")} pupils, we'll plan the move class by class so nothing gets lost during term.`;
  return `With around ${n.toLocaleString("en-UG")} pupils, we'll plan a staged roll-out with your team and help bring your existing records across.`;
}

export function demoAutoReply(r: DemoRequest) {
  const first = r.name.trim().split(/\s+/)[0] || r.name;
  const lines: string[] = [];
  lines.push(`Thank you for asking about a demo of EDUCOM for ${r.school}. We've received your request and someone from our team will email you within two working days to agree a time.`);
  if (r.role && ROLE_LINES[r.role]) lines.push(ROLE_LINES[r.role]);
  const size = sizeLine(r.students);
  if (size) lines.push(size);
  const skip = r.role === "Bursar" ? /fees/ : null; // the bursar line already covers fees
  const topics = r.message ? TOPICS.filter((t) => t.test.test(r.message!) && !(skip && skip.test(t.test.source))).slice(0, 4).map((t) => t.line) : [];
  if (topics.length) lines.push(...topics);
  else if (!r.message) lines.push("If there's anything particular you'd like to see, just reply to this email and we'll build the demo around it.");
  if (r.message) lines.push("We'll make sure the demo covers what you told us.");
  lines.push(r.phone ? `We may also call you on ${r.phone} if that's quicker.` : "If a phone call suits you better, reply with your number.");

  const subject = `Your EDUCOM demo for ${r.school}`;
  const text = [`Hello ${first},`, "", ...lines.flatMap((l) => [l, ""]), "Warm regards,", "The EDUCOM team", "educom.alfinega.com"].join("\n");
  const htmlLines = [`Hello ${escapeHtml(first)},`, ...lines.map(escapeHtml), "Warm regards,<br>The EDUCOM team"];
  return { subject, text, htmlLines };
}
