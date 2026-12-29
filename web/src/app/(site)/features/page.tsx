import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return {
    title: t("Features"),
    description: t("EDUCOM runs the whole school day for Ugandan schools: live lessons, report cards, fees by mobile money, and it keeps working offline on every device."),
  };
}

/* The hero is one real school day, so it is ordered by the clock. */
const DAY = [
  { at: "07:40", what: "Registers taken", note: "Parents of absent students get an SMS before first lesson ends." },
  { at: "10:00", what: "S3 Physics goes live", note: "40 students, one whiteboard, nobody left behind." },
  { at: "13:15", what: "Biology exam submitted", note: "The network dropped twice. Not one answer was lost." },
  { at: "16:30", what: "Term marks approved", note: "Report cards are on parents' phones by evening." },
  { at: "19:05", what: "UGX 450,000 received", note: "Paid by MTN MoMo. Receipt sent, books updated." },
];

const PLATFORMS = ["Windows", "Mac", "Linux", "Android", "iPhone", "Any browser"];

/* Everything that's live, grouped like the app's own menu (updated C-EDU-106). Names match the menu, so they read the same. */
const EVERYTHING: { group: string; text: string; items: string[] }[] = [
  { group: "Students", text: "From the first application to graduation day, every student's story in one place.",
    items: ["Admissions", "Students", "Details changes", "Attendance", "QR register", "Promotion", "Alumni"] },
  { group: "Teaching", text: "Timetables, live lessons, assignments, exams and report cards that work together.",
    items: ["Timetable", "Online classes", "Assignments", "Exams", "Grading", "Competency scores", "Report cards", "UNEB pack", "UNEB results", "Teaching insights", "Results in 3D", "Curriculum and subjects", "S3 and S4 electives", "Topic progress", "Learning lab", "Subject practice", "School competitions", "Video lessons"] },
  { group: "Money", text: "Fees, payroll, wallets and a school marketplace, with books that balance themselves.",
    items: ["Fees", "Finance reports", "Expenses", "Refunds", "Financial statements", "Withholding tax", "Match a statement", "Payroll", "Wallet", "Marketplace", "Courses", "Fees in several currencies"] },
  { group: "Community", text: "Announcements, chat, a school feed and student elections.",
    items: ["Announcements", "Events calendar", "Permission slips", "Mail", "Chat", "Questions and feedback", "Community feed", "Professional network", "Voting"] },
  { group: "Operations", text: "Staff and leave, transport, hostels, library and stores.",
    items: ["HR and leave", "Transport", "Hostel", "Library", "Inventory", "Fingerprint and card attendance devices", "Campuses and departments", "Bulk import"] },
  { group: "Leadership", text: "Dashboards for every role, analytics, a 3D campus and connections to your other systems.",
    items: ["Dashboard", "Analytics", "Campus 3D", "To-dos", "Safeguarding", "Safety controls", "Shared screens", "Help centre"] },
  { group: "Work and connect", text: "An office suite, a school website, five languages, and ways to connect your other systems and AI agents.",
    items: ["Documents, spreadsheets and slides", "Open and save Word, Excel and PowerPoint files", "Code editor", "Design tool", "School website", "English, Swahili, French, Luganda and Arabic", "Developer API", "MCP server for AI agents", "Apps for Windows, Mac, Linux and Android that work offline"] },
];

function Check() {
  return <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="mt-1 shrink-0 text-[var(--s-link)]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 9.5l3.5 3.5 7.5-8" /></svg>;
}

function Chapter({ id, title, lead, points, children, flip = false }: { id: string; title: string; lead: string; points: string[]; children: React.ReactNode; flip?: boolean }) {
  return (
    <section id={id} className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-2 lg:gap-16">
      <div className={flip ? "lg:order-2" : ""}>
        <h2 className="display text-3xl font-bold leading-[1.1] sm:text-[2.6rem]">{title}</h2>
        <p className="s-muted mt-4 max-w-xl text-lg leading-8">{lead}</p>
        <ul className="mt-7 space-y-3 leading-7">
          {points.map((p) => <li key={p} className="flex gap-3"><Check />{p}</li>)}
        </ul>
      </div>
      <div className={flip ? "lg:order-1" : ""}>{children}</div>
    </section>
  );
}

export default async function Features() {
  const { t } = await getT();
  return (
    <>
      {/* Hero: a school day, hour by hour. */}
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-14 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
          <div>
            <h1 className="display text-[2.7rem] font-extrabold leading-[1.02] sm:text-[4.2rem]">{t("One school day. Every part of it, in EDUCOM.")}</h1>
            <p className="s-muted mt-6 max-w-[34rem] text-lg leading-8">{t("Registers, live lessons, exams, marks, fees and messages to parents, for Ugandan secondary schools. It keeps working when the network doesn't, on every phone and computer your school already has.")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/contact" className="s-btn">{t("Book a demo")}</Link>
              <Link href="#everything" className="s-btn-quiet">{t("See everything inside")}</Link>
            </div>
          </div>

          <ol className="f-day relative rounded-3xl border border-[var(--s-line)] bg-[var(--s-card)] p-6 shadow-[0_24px_50px_-26px_rgba(19,32,26,.45)] sm:p-8" aria-label={t("A school day in EDUCOM")}>
            {DAY.map((d, i) => (
              <li key={d.at} className="f-tick relative grid grid-cols-[4.2rem_1fr] gap-4 pb-6 last:pb-0" style={{ ["--i" as string]: i }}>
                <time className="display text-lg font-bold tabular-nums text-[var(--s-link)]">{d.at}</time>
                <div className="relative border-l-2 border-[var(--s-line)] pl-5">
                  <span aria-hidden className="absolute -left-[7px] top-2 h-3 w-3 rounded-full bg-[var(--s-sun)] ring-4 ring-[var(--s-card)]" />
                  <p className="font-semibold">{t(d.what)}</p>
                  <p className="s-muted mt-0.5 text-sm leading-6">{t(d.note)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Offline is the promise most school systems can't make, so it gets the loudest band. */}
      <section id="offline" className="bg-[var(--s-green-deep)] text-white">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="display max-w-4xl text-[2.4rem] font-extrabold leading-[1.05] sm:text-6xl">{t("Network down? School carries on.")}</h2>
          <div className="mt-10 grid gap-10 lg:grid-cols-[1.3fr_1fr]">
            <p className="max-w-2xl text-lg leading-8 text-[#d3e6da]">{t("Take registers, enter marks or check a fee balance with no signal at all. Everything you need stays on your device, and catches up by itself the moment you're back online.")}</p>
            <div>
              <p className="font-semibold">{t("The same account, wherever you sign in")}</p>
              <ul className="mt-4 flex flex-wrap gap-2">
                {PLATFORMS.map((p) => <li key={p} className="rounded-full border border-[#3d6a55] px-4 py-1.5 text-sm">{t(p)}</li>)}
              </ul>
              <Link href="/download" className="mt-6 inline-flex rounded-full bg-[#fff] px-5 py-3 font-semibold text-[#0c3f2a] hover:bg-[#e9f2ec]">{t("Download the apps")}</Link>
            </div>
          </div>
        </div>
      </section>

      <Chapter id="live" title={t("Teach the whole class live, from anywhere")}
        lead={t("Start a lesson for one stream, several, or the whole school. Students join from a phone or laptop, wherever they are, and it feels like the classroom.")}
        points={[
          t("A whiteboard that never runs out of room"),
          t("Hands up and chat, so every student gets a voice"),
          t("Attendance that takes care of itself"),
        ]}>
        <figure className="overflow-hidden rounded-2xl border border-[var(--s-line)] bg-[var(--s-card)] shadow-[0_24px_50px_-26px_rgba(19,32,26,.45)]" aria-label={t("Example live lesson with a whiteboard")}>
          <div className="flex items-center justify-between border-b border-[var(--s-line)] px-4 py-2.5 text-sm">
            <span className="font-semibold">{t("S3 Physics · Motion graphs")}</span>
            <span className="flex items-center gap-1.5 rounded-full bg-[#c62828] px-2.5 py-0.5 text-xs font-semibold text-white"><span className="h-1.5 w-1.5 rounded-full bg-white" />{t("Live")}</span>
          </div>
          <div className="relative" style={{ background: "#ffffff" }}>
            <svg viewBox="0 0 400 240" className="block w-full" role="img" aria-label={t("A whiteboard with a graph of y equals x squared minus 2 and handwritten notes")}>
              <g stroke="#cfd8dc" strokeWidth="1">
                <line x1="40" y1="170" x2="250" y2="170" /><line x1="145" y1="30" x2="145" y2="215" />
              </g>
              <path d="M75 40 Q145 300 215 40" fill="none" stroke="#136542" strokeWidth="3" />
              <text x="158" y="205" fontSize="14" fill="#136542" fontFamily="ui-monospace, monospace">y = x² − 2</text>
              <path d="M270 60 q10 -14 22 0 t22 0 t22 0" fill="none" stroke="#1565c0" strokeWidth="2.5" strokeLinecap="round" />
              <text x="268" y="96" fontSize="15" fill="#1565c0" fontFamily="'Comic Sans MS', 'Segoe Print', cursive">v = u + at</text>
              <text x="268" y="122" fontSize="15" fill="#1565c0" fontFamily="'Comic Sans MS', 'Segoe Print', cursive">s = ut + ½at²</text>
              <rect x="266" y="140" width="110" height="44" rx="6" fill="none" stroke="#e65100" strokeWidth="2.5" />
              <text x="279" y="167" fontSize="13" fill="#e65100" fontFamily="'Comic Sans MS', 'Segoe Print', cursive">{t("exam question!")}</text>
            </svg>
            <div className="absolute bottom-3 right-3 grid h-14 w-20 place-items-center rounded-lg bg-[#13201a] text-[0.65rem] text-[#a7b6ae] ring-2 ring-white">Mr Okello</div>
          </div>
          <figcaption className="flex flex-wrap gap-x-5 gap-y-1 border-t border-[var(--s-line)] px-4 py-2.5 text-xs s-muted">
            <span>{t("38 of 41 here")}</span><span>{t("3 hands up")}</span><span>{t("Board: 112%")}</span>
          </figcaption>
        </figure>
      </Chapter>

      <div className="border-y border-[var(--s-line)] bg-[var(--s-wash)]">
        <Chapter id="marks" flip title={t("From the exam room to the report card, without retyping")}
          lead={t("Set exams and assignments online, gather marks from every teacher and publish report cards in an afternoon, not a week.")}
          points={[
          t("Online exams that survive a dropped connection"),
          t("Marks checked and approved before anyone sees them"),
          t("Report cards on parents' phones the day you publish"),
        ]}>
          <article className="ruled mx-auto max-w-md rounded-md border border-[var(--s-line)] bg-[var(--s-card)] px-6 pb-6 pt-5 shadow-[0_18px_40px_-18px_rgba(19,32,26,.35)]" style={{ transform: "rotate(1.2deg)" }} aria-label={t("Example report card")}>
            <div className="flex items-baseline justify-between border-b-2 border-[var(--s-ink)] pb-2">
              <p className="display text-lg font-bold">{t("Report card, Term 3")}</p>
              <p className="text-xs s-muted">{t("Example")}</p>
            </div>
            <p className="mt-2 text-sm">Brian Ssemakula, S4 Blue</p>
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-left text-xs s-muted"><th className="font-medium">{t("Subject")}</th><th className="font-medium">{t("Mark")}</th><th className="font-medium">{t("Grade")}</th></tr></thead>
              <tbody className="leading-7">
                {[["English", 81, "D1"], ["Mathematics", 92, "D1"], ["Science", 74, "D2"], ["Social Studies", 69, "C3"]].map(([s, m, g]) => (
                  <tr key={s}><td>{t(s as string)}</td><td className="tabular-nums">{m}</td><td className="font-semibold">{g}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 flex items-center gap-2 text-sm"><span className="rounded-full bg-[var(--s-green)] px-2.5 py-0.5 text-xs font-semibold text-white">{t("Approved by HOD")}</span><span className="s-muted">{t("Published 16:30")}</span></p>
          </article>
        </Chapter>
      </div>

      <Chapter id="fees" title={t("Fees that land in the books on their own")}
        lead={t("Parents pay from their phone with MTN MoMo or Airtel Money. The payment finds the right child, the receipt goes out, and your bursar's books are already up to date.")}
        points={[
          t("Invoice the whole school in one go"),
          t("Books that always balance, with no manual matching"),
          t("Staff payroll done in minutes"),
        ]}>
        <div className="relative mx-auto max-w-sm">
          <div className="rounded-[2rem] border-[6px] border-[var(--s-ink)] bg-[var(--s-card)] p-5 shadow-[0_24px_50px_-26px_rgba(19,32,26,.55)]" aria-label={t("Example fee balance on a parent's phone")}>
            <p className="text-xs s-muted">{t("Fees, Term 3")}</p>
            <p className="display mt-1 text-xl font-bold">Aisha Nansubuga, S2 East</p>
            <dl className="mt-4 space-y-2 text-sm">
              {[["Tuition", "380,000"], ["Boarding", "250,000"], ["Lunch", "70,000"]].map(([k, v]) => (
                <div key={k} className="flex justify-between"><dt className="s-muted">{t(k)}</dt><dd className="tabular-nums">UGX {v}</dd></div>
              ))}
              <div className="flex justify-between border-t border-[var(--s-line)] pt-2"><dt className="s-muted">{t("Paid")}</dt><dd className="tabular-nums">− UGX 700,000</dd></div>
              <div className="flex justify-between font-semibold"><dt>{t("Balance")}</dt><dd className="tabular-nums text-[var(--s-link)]">UGX 0</dd></div>
            </dl>
          </div>
          <div className="absolute -bottom-6 -right-3 w-56 rounded-xl bg-[var(--s-green-deep)] p-4 text-white shadow-xl sm:-right-10" style={{ transform: "rotate(2deg)" }}>
            <p className="text-xs text-[#a9cdb9]">{t("Payment received")}</p>
            <p className="display mt-1 text-2xl font-bold tabular-nums">UGX 450,000</p>
            <p className="mt-1 text-xs text-[#d3e6da]">{t("Airtel Money. Receipt sent.")}</p>
          </div>
        </div>
      </Chapter>

      <div className="border-y border-[var(--s-line)] bg-[var(--s-wash)]">
        <Chapter id="community" flip title={t("Keep parents close, and the whole school talking")}
          lead={t("Reach every parent by SMS and email in one step. Staff, parents and students stay in touch, and the whole school has a voice.")}
          points={[
          t("Parents told about absences the same morning"),
          t("Private, protected chat between school and home"),
          t("Fair student elections, run in a day"),
        ]}>
          <div className="mx-auto max-w-md space-y-3" aria-label={t("Example messages")}>
            <div className="max-w-[18rem] rounded-2xl rounded-bl-sm border border-[var(--s-line)] bg-[var(--s-card)] px-4 py-3 text-sm shadow-sm">
              <p className="text-xs s-muted">{t("SMS from Mutundwe Hill School")}</p>{t("Visiting day is Saturday 9am to 4pm. Term 3 reports will be handed out.")}</div>
            <div className="ml-auto max-w-[17rem] rounded-2xl rounded-br-sm bg-[var(--s-green)] px-4 py-3 text-sm text-white shadow-sm">{t("Thank you. Can I meet Aisha's class teacher that day?")}</div>
            <div className="max-w-[19rem] rounded-2xl rounded-bl-sm border border-[var(--s-line)] bg-[var(--s-card)] px-4 py-3 text-sm shadow-sm">
              <p className="text-xs s-muted">{t("Ms Nakato, class teacher")}</p>{t("Yes, I'll be in S2 East from 10am. See you there.")}</div>
            <div className="rounded-2xl border border-[var(--s-line)] bg-[var(--s-card)] p-4 text-sm shadow-sm">
              <p className="font-semibold">{t("Head prefect election")}</p>
              {[["Daniel M.", 46], ["Grace A.", 38], ["Peter K.", 16]].map(([n, v]) => (
                <div key={n} className="mt-2.5">
                  <div className="flex justify-between text-xs"><span>{n}</span><span className="tabular-nums s-muted">{v}%</span></div>
                  <div className="mt-1 h-2 rounded-full bg-[var(--s-wash)]"><div className="h-2 rounded-full bg-[var(--s-green)]" style={{ width: `${v}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        </Chapter>
      </div>

      <Chapter id="safety" title={t("Built for a place where children are online")}
        lead={t("Child safety and money were designed in from day one. Each person sees exactly what their role needs, and nothing more.")}
        points={[
          t("Strong sign-in that keeps accounts in the right hands"),
          t("Concerns about a child reach the right person, quietly"),
          t("A clear record of every important change"),
        ]}>
        <div className="mx-auto max-w-sm rounded-3xl border border-[var(--s-line)] bg-[var(--s-card)] p-7 text-center shadow-[0_24px_50px_-26px_rgba(19,32,26,.45)]" aria-label={t("Example sign-in prompt")}>
          <p className="display text-xl font-bold">{t("Is this you signing in?")}</p>
          <p className="s-muted mt-2 text-sm">{t("Chrome on Windows, just now")}</p>
          <p className="s-muted mt-6 text-sm">{t("Tap the number shown on that screen")}</p>
          <div className="mt-3 flex justify-center gap-3">
            {[27, 64, 13].map((n) => (
              <span key={n} className={`display grid h-16 w-16 place-items-center rounded-full text-2xl font-bold ${n === 64 ? "bg-[var(--s-green)] text-white" : "border-2 border-[var(--s-line)]"}`}>{n}</span>
            ))}
          </div>
          <p className="mt-6 text-sm font-semibold text-[var(--s-link)]">{t("No, it's not me")}</p>
        </div>
      </Chapter>

      <div className="border-y border-[var(--s-line)] bg-[var(--s-wash)]">
        <Chapter id="money" flip title={t("A cashless school shop parents stay in charge of")}
          lead={t("Students pay at the canteen and school shop from their wallet. Parents top up from home and always know where the money went.")}
          points={[
          t("Parents set the limits"),
          t("A safe school marketplace for buying and selling"),
          t("No cash to lose, no change to count"),
        ]}>
          <div className="mx-auto max-w-sm rounded-3xl bg-[var(--s-green-deep)] p-6 text-white shadow-[0_24px_50px_-26px_rgba(19,32,26,.55)]" aria-label={t("Example student wallet")}>
            <p className="text-sm text-[#a9cdb9]">{t("Brian's wallet")}</p>
            <p className="display mt-1 text-4xl font-extrabold tabular-nums">UGX 38,500</p>
            <div className="mt-5 rounded-xl bg-white/10 p-3 text-sm">
              <div className="flex justify-between"><span>{t("Daily limit set by Mum")}</span><span className="tabular-nums">UGX 5,000</span></div>
              <div className="mt-2 h-2 rounded-full bg-white/15"><div className="h-2 w-[60%] rounded-full bg-[var(--s-sun)]" /></div>
              <p className="mt-1.5 text-xs text-[#bcd5c7]">{t("UGX 3,000 spent today")}</p>
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {[["Canteen, chapati and tea", "− 2,000"], ["Bookshop, ruled exercise book", "− 1,000"], ["Top-up from Mum", "+ 20,000"]].map(([w, a]) => (
                <li key={w} className="flex justify-between gap-3"><span className="text-[#d3e6da]">{t(w)}</span><span className="tabular-nums">{a}</span></li>
              ))}
            </ul>
          </div>
        </Chapter>
      </div>

      {/* The full index, grouped the way the app's own menu is. */}
      <section id="everything" className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="display max-w-3xl text-3xl font-bold leading-tight sm:text-[2.6rem]">{t("Everything inside, in every plan")}</h2>
        <p className="s-muted mt-3 max-w-2xl text-lg">{t("No add-ons to buy later. Each person sees only what their role allows, and one login works across every school they belong to.")}</p>
        <div className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {EVERYTHING.map((g) => (
            <div key={g.group} className="border-t-2 border-[var(--s-ink)] pt-4">
              <h3 className="display text-xl font-bold">{t(g.group)}</h3>
              <p className="s-muted mt-3 leading-7">{t(g.text)}</p>
              <ul className="mt-4 flex flex-wrap gap-1.5 text-sm">
                {g.items.map((x) => <li key={x} className="rounded-full border border-[var(--s-line)] px-3 py-1">{t(x)}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5">
        <div className="relative overflow-hidden rounded-3xl bg-[var(--s-green)] px-6 py-14 text-center text-white sm:px-12 sm:py-20">
          <h2 className="display mx-auto max-w-3xl text-4xl font-extrabold leading-[1.05] sm:text-6xl">{t("See tomorrow's school day in EDUCOM")}</h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-[#e3f0e8]">{t("Tell us about your school. We'll load your own classes and fee structure and walk you through it.")}</p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link href="/contact" className="inline-flex rounded-full bg-[#fff] px-6 py-3 font-semibold text-[#0c3f2a] hover:bg-[#e9f2ec]">{t("Book a demo")}</Link>
            <Link href="/pricing" className="inline-flex rounded-full border-[1.5px] border-white px-6 py-3 font-semibold text-white hover:bg-white/10">{t("See pricing")}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
