/* The help centre's articles (C-EDU-070): short guides written for EDUCOM's own screens. */

export type HelpArticle = { slug: string; section: string; title: string; summary: string; steps: string[]; links: { href: string; label: string }[]; who: "everyone" | "staff" | "admin" | "families" };

export const HELP_SECTIONS = ["Getting started", "Students", "Teaching", "Money", "Community", "Safety and privacy", "Families", "Developers"] as const;

export const HELP_ARTICLES: HelpArticle[] = [
  { slug: "set-up-your-school", section: "Getting started", who: "admin", title: "Set up your school", summary: "The dashboard shows a checklist of the first steps. Work down it, and each step ticks itself when your data shows it is done.",
    steps: ["Open Settings and add the school's address and phone.", "Add the school year; EDUCOM splits it into three terms you can adjust.", "Check the classes and choose your subjects under Curriculum and subjects.", "Add staff under Users, then say who teaches which class and subject.", "Import or add students, link their parents, set fees and build the timetable."],
    links: [{ href: "/dashboard", label: "Dashboard checklist" }, { href: "/settings", label: "Settings" }] },
  { slug: "add-staff", section: "Getting started", who: "admin", title: "Add teachers and staff", summary: "Every person has their own login and sees only the work their role allows.",
    steps: ["Open Users and choose Add user.", "Pick the role (teacher, head of department, bursar and so on) and the department.", "EDUCOM emails a sign-in link; they choose their own password.", "Use Roles to give someone extra permissions without changing their role."],
    links: [{ href: "/users", label: "Users" }, { href: "/roles", label: "Roles" }] },
  { slug: "import-students", section: "Students", who: "admin", title: "Import students from Excel", summary: "Download the template, fill one row per student and upload it. EDUCOM checks every row before anything is saved, and the file itself is never kept.",
    steps: ["Open Import and download the template.", "Fill the columns; admission numbers must be unique.", "In the consent columns, write yes or no for what each parent answered. Leave a cell blank if nobody has asked yet; EDUCOM never fills in a yes.", "Choose the file: EDUCOM reads it in your browser and shows any problems row by row.", "Fix the rows it flags, then confirm. Each student gets a login made from the school code and admission number."],
    links: [{ href: "/import", label: "Import" }, { href: "/students/logins", label: "Printable logins" }] },
  { slug: "attendance", section: "Students", who: "staff", title: "Take attendance", summary: "Mark a class register on the Attendance page, or let students check in by scanning a changing QR code.",
    steps: ["Open Attendance, choose the class and date, and mark each learner.", "For a QR register, open QR register, start it, and show the code on a screen.", "Students scan it on their own phones; the code changes every few seconds so it can't be shared.", "Close the register to mark everyone who didn't check in as absent."],
    links: [{ href: "/attendance", label: "Attendance" }, { href: "/attendance/qr", label: "QR register" }] },
  { slug: "video-library", section: "Teaching", who: "staff", title: "Use a video from EDUCOM's library", summary: "EDUCOM keeps videos it has checked, by subject and class. Teachers add one to their classes in a few taps.",
    steps: ["Open Video lessons and press Choose from EDUCOM's library.", "Search, or pick a subject and class, and watch the video first.", "Tick your classes and press Add video. Learners see it with their other videos, and you see who watched.", "If EDUCOM takes a video down, it stops for every class; choose another one."],
    links: [{ href: "/videos", label: "Video lessons" }] },
  { slug: "shared-screens", section: "Community", who: "staff", title: "Show votes or a timetable on a shared screen", summary: "A code opens a view-only board on a classroom or hall screen until a day you choose. Nobody signs in on it.",
    steps: ["Open Shared screens, name the screen, tick what it shows and choose the last day it works.", "Press Make the code and write it down; it is shown once.", "On the classroom computer, open the address shown and type the code.", "Live votes show totals only, never who voted. A secret ballot's totals start at five votes and move a few at a time.", "Turn the screen off, or make a new code, at any time. Every use is in the audit log."],
    links: [{ href: "/screens", label: "Shared screens" }, { href: "/voting", label: "Voting" }] },
  { slug: "grade-scales", section: "Teaching", who: "staff", title: "Give some classes their own grade scale", summary: "O-Level, A-Level and Cambridge classes can each have their own grades and pass mark.",
    steps: ["Open Settings, then Grade scales by class.", "Press O-Level, A-Level or Cambridge to start from common bands, then change them to your school's own.", "Tick the classes that use the scale and save.", "Marks stay the same. Report cards for those classes show the new letter grades, including ones already published."],
    links: [{ href: "/settings/grade-scales", label: "Grade scales by class" }] },
  { slug: "mark-sheets", section: "Teaching", who: "staff", title: "Enter marks and publish results", summary: "Teachers enter coursework and exam marks; the head of department publishes them. Published marks change only through a correction with a reason.",
    steps: ["Open Grading, choose the term, class and subject.", "Enter marks and save a draft, or submit when the sheet is complete.", "To give several tests in a term, open Tests this term on the sheet and add each test with what it is marked out of and its weight. EDUCOM works out the coursework mark from them.", "To type marks in Excel instead, open Marks from Excel on the sheet, download the class's sheet, fill it in and choose the file. Check the marks, then save.", "The head of department checks submitted sheets and publishes them.", "To change a published mark, use Correct, give the reason, and the student and parents are told."],
    links: [{ href: "/grading", label: "Grading" }, { href: "/gradebook", label: "Competency scores" }] },
  { slug: "exams-and-question-bank", section: "Teaching", who: "staff", title: "Set an online exam and use the question bank", summary: "Build an exam from your own questions or the school's shared question bank, schedule it, then mark short answers and release results.",
    steps: ["Open Exams and create a draft for your class and subject.", "Add questions, or tick questions from the question bank.", "Schedule it; students start within the window and their answers save as they go.", "After it closes, mark any short answers and release the results.", "Use Save to question bank on a good question so colleagues can reuse it."],
    links: [{ href: "/exams", label: "Exams" }, { href: "/exams/bank", label: "Question bank" }] },
  { slug: "coding-practice", section: "Teaching", who: "everyone", title: "Practise coding and earn points", summary: "Students solve Python and JavaScript challenges in the browser. Each first correct answer earns points, and teachers can add challenges of their own.",
    steps: ["Open Coding practice and pick a challenge. Easy ones give 10 points, medium 20 and hard 30.", "Press Run to try your code, then Check my answer to have it marked. You can try as often as you like.", "Practise on days in a row to build a streak.", "Teachers: press Add a challenge to write your own, and open a class to see how each student is getting on.", "The leaderboard shows first names and one initial, only inside the school. The school admin can hide it from students."],
    links: [{ href: "/lab/practice", label: "Coding practice" }] },
  { slug: "questions-and-feedback", section: "Teaching", who: "everyone", title: "Ask a teacher, or give the school feedback", summary: "Students ask a teacher of their class a question or for a session. Anyone at the school can send feedback to its admins.",
    steps: ["Open Questions and feedback and press Ask a teacher, or Give feedback.", "Choose the teacher and subject, write a few words and your message, then press Send.", "Teachers: open For me, answer, and set a day, time and place when a student asks for a session.", "Press It's settled, close it when you're done.", "The school's admins and safeguarding lead can read questions to teachers, to keep students safe. To report a worry about someone's safety, use Report a concern."],
    links: [{ href: "/questions", label: "Questions and feedback" }, { href: "/safeguarding", label: "Safeguarding" }] },
  { slug: "course-progress", section: "Teaching", who: "everyone", title: "Finish a course and get a certificate", summary: "Mark each lesson as you finish it. When every lesson is done, EDUCOM makes a certificate you can print.",
    steps: ["Open Courses and a course you've joined.", "Read a lesson, then press I've finished this lesson. The bar shows how far you are.", "After the last lesson, press Open your certificate, then Print or save as PDF.", "Parents see how far their child is on the same page.", "If you made the course, the table under its lessons shows how each learner is getting on. Add every lesson before you publish, because a learner who has done them all gets the certificate straight away."],
    links: [{ href: "/market/courses", label: "Courses" }] },
  { slug: "competitions", section: "Teaching", who: "everyone", title: "Enter learners in a competition", summary: "Keep a competition's stages, its team and the results in one place. Families see their own child's entry.",
    steps: ["Open Competitions. Teachers press Add a competition and write its stages with their dates.", "Open the competition, choose a class and tick the learners who take part.", "Tick learners in the team and choose what changed: through to a stage, didn't go through, or a result.", "The fee mark is only a note for your own list. Take real payments in Fees.", "Press Download the team to get an Excel list for the organiser. Use a permission slip to ask parents to agree to the trip."],
    links: [{ href: "/competitions", label: "Competitions" }, { href: "/events/slips", label: "Permission slips" }] },
  { slug: "teaching-insights", section: "Teaching", who: "staff", title: "Read your teaching insights", summary: "See each class's average against last term, what is waiting to be marked, and which learners may fall below the pass mark.",
    steps: ["Open Teaching insights.", "Each line is one class and subject you teach.", "Learners to watch lists predictions below or close to the pass mark, from their published results so far.", "Predictions are a guide for where to spend time, not a verdict on a learner."],
    links: [{ href: "/insights", label: "Teaching insights" }] },
  { slug: "report-cards", section: "Teaching", who: "staff", title: "Print and send report cards", summary: "Report cards are built from published results only. Download one or a whole class as a PDF, or email them to parents.",
    steps: ["Open Report cards and choose the term and class.", "Download the PDF to print, or choose Email to parents and confirm the results are final.", "Parents also see the report card in the portal."],
    links: [{ href: "/reports", label: "Report cards" }] },
  { slug: "fees", section: "Money", who: "staff", title: "Set fees and record payments", summary: "Fees are set per term. Invoices follow from the fee list, and every payment gets a receipt.",
    steps: ["Open Fees and add this term's fee items (by class or day and boarding if needed).", "Generate invoices for the term.", "Record payments as they come in; mobile money payments clear automatically once the network confirms them.", "Finance reports show what was billed and collected."],
    links: [{ href: "/fees", label: "Fees" }, { href: "/fees/reports", label: "Finance reports" }] },
  { slug: "wallets-and-market", section: "Money", who: "everyone", title: "Wallets and the school marketplace", summary: "Wallets hold money for the school marketplace. Payments are held safely until the buyer confirms they received the item.",
    steps: ["Top up a wallet by mobile money or cash at the bursar.", "Buy a live listing; the money is held until you confirm receipt.", "If something is wrong, raise a problem before confirming and the school decides.", "The side a decision goes against can appeal once within 72 hours; another member of staff decides, and the money moves after that.", "Digital items (typed notes and guides) open on the order page as soon as you've paid.", "Adult sellers can pay to promote a listing when the school switches it on.", "Schools that join can buy and sell adults' digital items across EDUCOM schools; the seller's school decides any problem.", "Parents can set a daily limit and approve larger purchases for their children."],
    links: [{ href: "/wallet", label: "Wallet" }, { href: "/market", label: "Marketplace" }] },
  { slug: "announcements-and-events", section: "Community", who: "staff", title: "Send announcements and plan events", summary: "Announcements reach the people you choose in the app, and by email or SMS where the school has turned them on.",
    steps: ["Open Announcements, write the message and pick who it is for.", "Add events to the calendar, and ask for replies if you need numbers.", "Use permission slips when parents need to agree to a trip."],
    links: [{ href: "/announcements", label: "Announcements" }, { href: "/events", label: "Events calendar" }] },
  { slug: "chat", section: "Community", who: "everyone", title: "Chat safely", summary: "Chats are end to end encrypted: only the people in a conversation can read the messages. Who may message whom follows the school's rules.",
    steps: ["Open Chat and start a conversation with someone you're allowed to message.", "Teachers can make a class group for their class.", "Report anything worrying; the school's safeguarding lead is told."],
    links: [{ href: "/chat", label: "Chat" }] },
  { slug: "community-feed", section: "Community", who: "everyone", title: "Follow people, share posts and find topics", summary: "The community feed is for everyone at the school. Follow people to see their posts in one place, share posts you like, and add topics with hashtags.",
    steps: ["Press Follow next to a name. Only you see who you follow, and nobody is told.", "Open Following at the top of the feed to see posts from the people you follow.", "Write a hashtag such as #sportsday in a post to add a topic. Trending this week shows the topics most people are using.", "Press Share under a post to pass it on, with a note if you like. A share is never shown to anyone younger than the original allows."],
    links: [{ href: "/feed", label: "Community feed" }] },
  { slug: "professional-network", section: "Community", who: "staff", title: "Meet staff at other schools", summary: "The professional network lets teachers and school staff across EDUCOM share what they teach, find a mentor and connect. Students and parents never see it.",
    steps: ["Open Professional network and fill in your headline, skills and years teaching.", "Tick List my profile when you are ready for others to find you. Your profile shows no phone number or email address.", "Search by subject or skill, or tick Open to mentoring to find a mentor, then press Connect.", "Accept or decline requests sent to you. You can remove a connection at any time."],
    links: [{ href: "/network", label: "Professional network" }] },
  { slug: "parent-consents", section: "Safety and privacy", who: "staff", title: "Record what parents agree to", summary: "Six questions cover enrolment, records, storage in the United States, health details, chat and live classes, and photos. An unanswered question is never taken as a yes.",
    steps: ["When you enrol a student, read the summary and the questions to the parent and write down only what they answered.", "Open Consents under Students to see who still has questions to answer.", "To add answers later, open the student, choose Docs & Compliance, then Write down a parent's answers.", "What the school writes down shows as not yet confirmed until the parent answers in their own portal.", "After a no to health details, staff can't add new ones. After a no to chat and live classes, the learner can't send messages or join a class."],
    links: [{ href: "/students/consents", label: "Consents" }] },
  { slug: "privacy-requests", section: "Safety and privacy", who: "admin", title: "Handle data requests and breaches", summary: "Keep a record of every request from the public about their data, and of any data breach, with the dates the law expects.",
    steps: ["Open Data protection and record the request with the date it was received.", "EDUCOM shows the date the answer is due.", "Record what was done, or why it was refused, to close it.", "For a breach, record what happened and mark when you reported it and told the people affected."],
    links: [{ href: "/privacy", label: "Data protection" }] },
  { slug: "safeguarding", section: "Safety and privacy", who: "staff", title: "Raise a safeguarding concern", summary: "Anyone can flag a concern about a learner. Only the safeguarding lead and those they allow see the case.",
    steps: ["Open Safeguarding and choose Raise a concern.", "Say what you saw or heard, in your own words.", "The safeguarding lead is told straight away and keeps the case notes."],
    links: [{ href: "/safeguarding", label: "Safeguarding" }] },
  { slug: "parents-portal", section: "Families", who: "families", title: "Use the parent portal", summary: "See your children's results, attendance, fees and messages from the school in one place.",
    steps: ["Sign in with the email the school has for you.", "Choose a child to see their report card, attendance and balance.", "Ask the school to correct your details from the portal.", "Answer permission slips and event replies there too."],
    links: [{ href: "/portal", label: "Portal" }] },
  { slug: "answer-consents", section: "Families", who: "families", title: "Answer the consent questions", summary: "Read a short summary of how your child's records are kept, then say yes or no to each question. You can change an answer later.",
    steps: ["Open the portal and choose Consents.", "Read the summary, then each question and what a no means.", "Choose yes or no for each question and press Save my answers. If the school wrote something down for you, this confirms or corrects it.", "To change an answer later, use the button beside it. Some changes go to the school as a request it must answer."],
    links: [{ href: "/portal/consents", label: "Consents" }] },
  { slug: "students-start", section: "Families", who: "families", title: "For students: your first sign-in", summary: "Sign in with the username and starting password the school gave you, then choose your own password.",
    steps: ["Type your username (it includes your school code) and the starting password.", "Choose a new password you haven't used anywhere else.", "Your timetable, assignments and exams are on the menu."],
    links: [{ href: "/account", label: "Your account" }] },
  { slug: "developer-api", section: "Developers", who: "admin", title: "Connect another system with the API", summary: "Every feature can be used from your own systems through EDUCOM's API, with keys that only do what you allow.",
    steps: ["Open Developer API and create a key, ticking only the scopes it needs.", "Send the key as a bearer token; it acts as you, with your permissions.", "Scopes marked as moving money can buy, refund and approve payroll, so give them only to keys that need them.", "Every change made with a key is in the audit log."],
    links: [{ href: "/api-keys", label: "Developer API" }, { href: "/docs/api", label: "API reference" }] },
];

/** Articles for this reader that contain every word searched for. */
export function searchHelp(articles: HelpArticle[], q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return articles;
  return articles.filter((a) => { const hay = `${a.title} ${a.summary} ${a.steps.join(" ")}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

/** Which articles a person sees: families see family guides and the shared ones; staff see all but admin-only ones unless they run settings. */
export function articlesFor(o: { family: boolean; admin: boolean }) {
  return HELP_ARTICLES.filter((a) => a.who === "everyone" || (o.family ? a.who === "families" : a.who === "staff" || (a.who === "admin" && o.admin) || a.who === "families"));
}
