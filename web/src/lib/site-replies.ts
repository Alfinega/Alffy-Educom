import "server-only";
import { escapeHtml } from "./mail";
import { fill } from "./i18n-dict";

type T = (en: string) => string;
const same: T = (en) => en;

/**
 * Builds the automatic reply to a demo request from what the sender actually wrote:
 * their role, school size and the words in their message. Plain rules, no AI,
 * so the reply is predictable and never promises anything EDUCOM can't do.
 */
export type DemoRequest = { name: string; school: string; role?: string | null; students?: number | null; message?: string | null; phone?: string | null };

const ROLE_LINES: Record<string, string> = {
  "Head teacher": "As head teacher you'll want the whole-school view first, so we'll open with the dashboard: attendance, results and fee collection on one screen, and approvals waiting for you.",
  "Director or owner": "As a director you'll care most about money and oversight, so we'll show fee collection, how every shilling stays traceable, and how you can follow more than one school from a single login.",
  "Bursar": "Since you run the money, we'll start where bursars save time first: fees with mobile money (MTN MoMo and Airtel Money), automatic receipts and balances parents can see for themselves.",
  "Deputy or director of studies": "For a director of studies the heart of it is academics, so we'll walk through timetables, marks entry, report cards and how grade corrections are approved.",
  "Teacher": "For teachers we'll keep it practical: taking attendance in seconds, entering marks, setting assignments and running a live online lesson with the whiteboard.",
};

/** Benefit-level lines matched to words in a message. They say what a school gets, never how EDUCOM is built. */
const TOPICS: { test: RegExp; line: string }[] = [
  { test: /\b(board|boarding|hostel|dorm|dormitor)/i, line: "You mentioned boarding: EDUCOM has hostel management built in, so rooms, beds and boarders are always in order." },
  { test: /\b(campus|campuses|branch|branches|schools)\b/i, line: "Running more than one campus is fine: one login covers several schools, each with its own classes, fees and staff." },
  { test: /\b(spreadsheets?|excel|csv|paper|manual|exercise books?)\b/i, line: "Moving off spreadsheets or paper is easier than it sounds: we help bring your existing records across in one go." },
  { test: /\b(fees?|momo|mobile money|airtel|mtn|payments?)\b/i, line: "On fees, parents can pay by mobile money and the school sees it straight away, with every payment easy to trace." },
  { test: /\b(report|reports|results|marks|grades|exam|exams|uneb)\b/i, line: "For results, marks go in once and report cards come out ready to print or share, with exams that can also be done online." },
  { test: /\b(attendance|register|absent)\b/i, line: "Attendance takes seconds per class, and parents can be told the same day when a learner is missing." },
  { test: /\b(transport|bus|buses|van)\b/i, line: "Transport is covered too: routes, vehicles and which learners ride which bus." },
  { test: /\b(payroll|salary|salaries|staff|hr|paye|nssf)\b/i, line: "For staff, EDUCOM handles HR, leave and payroll with statutory deductions worked out for you." },
  { test: /\b(online|virtual|zoom|lesson|lessons|remote|e-?learning)\b/i, line: "Live online lessons run inside EDUCOM, with video, screen sharing and a shared whiteboard, so there's no separate app to buy." },
  { test: /\b(internet|offline|network|connection|power|data)\b/i, line: "Patchy internet is expected: the EDUCOM apps keep working offline and catch up when the connection comes back." },
  { test: /\b(parent|parents)\b/i, line: "Parents get their own portal and app to follow results, attendance and fees." },
  { test: /\b(library|books)\b/i, line: "The library is covered too, so you always know which books are out and with whom." },
  { test: /\b(price|pricing|cost|how much|budget|afford)\b/i, line: "On price, we bill per term in UGX, in step with when fees come in, and we'll go through the numbers for your school on the call." },
];

function sizeLine(n: number | null | undefined, t: T) {
  if (!n) return null;
  const v = n.toLocaleString("en-UG");
  if (n < 300) return fill(t("With about %s students getting started is quick, and we'll help your team set up classes and fees."), v);
  if (n < 1500) return fill(t("For a school of about %s students, we'll plan the move class by class so nothing gets lost during term."), v);
  return fill(t("With around %s students, we'll plan a staged roll-out with your team and help bring your existing records across."), v);
}

/** The automatic reply, in the sender's language when the site was in one (C-EDU-105). */
export function demoAutoReply(r: DemoRequest, t: T = same) {
  const first = r.name.trim().split(/\s+/)[0] || r.name;
  const lines: string[] = [];
  lines.push(fill(t("Thank you for asking about a demo of EDUCOM for %s. We've received your request and someone from our team will email you within two working days to agree a time."), r.school));
  if (r.role && ROLE_LINES[r.role]) lines.push(t(ROLE_LINES[r.role]));
  const size = sizeLine(r.students, t);
  if (size) lines.push(size);
  const topics = topicLines(r.message, 4, r.role === "Bursar" ? /fees/ : undefined).map(t); // the bursar line already covers fees
  if (topics.length) lines.push(...topics);
  else if (!r.message) lines.push(t("If there's anything particular you'd like to see, just reply to this email and we'll build the demo around it."));
  if (r.message) lines.push(t("We'll make sure the demo covers what you told us."));
  lines.push(r.phone ? fill(t("We may also call you on %s if that's quicker."), r.phone) : t("If a phone call suits you better, reply with your number."));

  const subject = fill(t("Your EDUCOM demo for %s"), r.school);
  const text = [fill(t("Hello %s,"), first), "", ...lines.flatMap((l) => [l, ""]), t("Warm regards,"), t("The EDUCOM team"), "educom.alfinega.com"].join("\n");
  const htmlLines = [fill(t("Hello %s,"), escapeHtml(first)), ...lines.map(escapeHtml), `${escapeHtml(t("Warm regards,"))}<br>${escapeHtml(t("The EDUCOM team"))}`];
  return { subject, text, htmlLines };
}

/** Up to `max` benefit lines for the words in a message. */
export function topicLines(message: string | null | undefined, max = 4, skip?: RegExp) {
  if (!message) return [];
  return TOPICS.filter((t) => t.test.test(message) && !(skip && skip.test(t.test.source))).slice(0, max).map((t) => t.line);
}

/** The topics on the public inquiry form, each with the reply's opening line for it. */
export const INQUIRY_TOPICS: Record<string, string> = {
  "General question": "Thanks for your question. A member of our team will read it properly and reply within two working days.",
  "Pricing and plans": "Thanks for asking about pricing. We price per term in UGX, in step with when school fees come in, and we'll send you figures that fit your school's size.",
  "Partnership or reselling": "Thanks for your interest in working with us. We're always glad to hear from people who want to bring better school management to more schools, and our partnerships lead will be in touch.",
  "Help for my school": "Sorry you need help. We've passed your message to our support team, who will get back to you as quickly as they can.",
  "Media or press": "Thanks for getting in touch. We've passed your message to the right person and they'll reply soon.",
  "Something else": "Thanks for getting in touch. We've received your message and someone from our team will reply within two working days.",
};

export type Inquiry = { name: string; topic: string; message: string; organisation?: string | null; phone?: string | null };

export function inquiryAutoReply(r: Inquiry, t: T = same) {
  const first = r.name.trim().split(/\s+/)[0] || r.name;
  const lines: string[] = [t(INQUIRY_TOPICS[r.topic] ?? INQUIRY_TOPICS["Something else"])];
  // Existing schools want help, not a sales pitch; everyone else hears what EDUCOM can do for them.
  const benefits = r.topic === "Help for my school" ? [] : topicLines(r.message, 3, r.topic === "Pricing and plans" ? /price/ : undefined).map(t);
  if (benefits.length) lines.push(t("While you wait, a word on what you mentioned:"), ...benefits);
  if (r.topic !== "Help for my school") lines.push(t("If you'd like to see EDUCOM with your own school's classes and fees, you can book a free demo at educom.alfinega.com/contact."));
  if (r.phone) lines.push(fill(t("If it's easier, we can also call you on %s."), r.phone));
  lines.push(t("For your records, this is what you sent us:"));
  const quoted = r.message.length > 600 ? `${r.message.slice(0, 600)}…` : r.message;
  const subject = r.organisation ? fill(t("We've received your message (%s)"), r.organisation) : t("We've received your message");
  const text = [fill(t("Hello %s,"), first), "", ...lines.flatMap((l) => [l, ""]), quoted.split("\n").map((l) => `> ${l}`).join("\n"), "", t("Warm regards,"), t("The EDUCOM team"), "educom.alfinega.com"].join("\n");
  const htmlLines = [
    fill(t("Hello %s,"), escapeHtml(first)),
    ...lines.map(escapeHtml),
    `<span style="display:block;border-left:3px solid #d1d5db;padding-left:12px;color:#4b5563;white-space:pre-wrap">${escapeHtml(quoted)}</span>`,
    `${escapeHtml(t("Warm regards,"))}<br>${escapeHtml(t("The EDUCOM team"))}`,
  ];
  return { subject, text, htmlLines };
}
