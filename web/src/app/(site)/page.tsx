import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: { absolute: "EDUCOM: school management for Ugandan schools" },
  description: "Admissions, attendance, marks, report cards and school fees by mobile money, for Ugandan primary and secondary schools. One login for staff, parents and students.",
};

const TERM = [
  { title: "Admit", text: "Applications, interviews and offers in one list. Accepted pupils move into the enrolment form without retyping." },
  { title: "Enrol", text: "A six-step enrolment covering guardians, health, consent and fee plan, with student and admission numbers issued for you." },
  { title: "Teach", text: "Registers in two taps, a timetable that refuses clashes, assignments and timed online exams." },
  { title: "Mark", text: "Teachers enter coursework and exam marks for their own classes. The HOD or head approves before anyone else sees them." },
  { title: "Report", text: "Report cards built from published marks, printable for the noticeboard and open to parents on their phones." },
  { title: "Promote", text: "End-of-year promotion against your pass rules, with repeats and graduations recorded for the next year." },
];

const PEOPLE = [
  { who: "Head teachers and admins", does: ["Dashboard of enrolment, fees and attendance", "Analytics by class and subject", "Staff, roles and permissions", "Announcements by SMS and email", "Polls and student elections"] },
  { who: "Bursars", does: ["Fee structures by class and day or boarding", "Invoices for the whole school in one go", "MTN MoMo and Airtel Money payments", "Receipts and a ledger that always balances", "Payroll with PAYE and NSSF"] },
  { who: "Teachers", does: ["Registers and absence alerts to parents", "Marks for the classes they teach", "Assignments and timed online exams", "Leave requests and payslips", "Chat with colleagues and parents"] },
  { who: "Parents and students", does: ["Results the day they are published", "Fee balance and pay from the phone", "Attendance and the timetable", "School announcements", "A wallet for the school shop, with parent limits"] },
];

const OPS = ["Transport routes", "Hostels and beds", "Library loans", "Stores and inventory", "Alumni and transcripts", "Bulk import from spreadsheets"];

const SAFETY = [
  { title: "Two-step sign-in", text: "Codes from an authenticator app, required for the roles you choose." },
  { title: "Child safeguarding", text: "Any teacher can flag a concern. Cases go only to the safeguarding lead." },
  { title: "Content filter", text: "Posts, chats and announcements are screened before they reach children." },
  { title: "Audit log", text: "Every grade change, payment and permission change is recorded with who did it." },
];

export default function Home() {
  return (
    <>
      {/* Hero: the three things a Ugandan parent actually receives from school, on the page. */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-14 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div>
          <h1 className="display text-[2.6rem] font-extrabold leading-[1.04] sm:text-[3.6rem]">Run the whole school term from one login.</h1>
          <p className="s-muted mt-6 max-w-[34rem] text-lg leading-8">
            Admissions, registers, marks, report cards and school fees for Ugandan primary and secondary schools.
            Parents pay by MTN MoMo or Airtel Money and see results the day you publish them.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/contact" className="s-btn">Book a demo</Link>
            <Link href="#term" className="s-btn-quiet">See how a term runs</Link>
          </div>
          <p className="s-muted mt-6 text-sm">Already using EDUCOM? <Link href="/login" className="font-semibold text-[var(--s-link)] underline-offset-4 hover:underline">Sign in</Link></p>
        </div>

        <div className="relative mx-auto w-full max-w-[30rem] sm:pb-40" aria-label="Example of what parents receive">
          <article className="arrive ruled rounded-md border border-[var(--s-line)] bg-[var(--s-card)] px-6 pb-6 pt-5 shadow-[0_18px_40px_-18px_rgba(19,32,26,.35)]" style={{ ["--r" as string]: "-1.5deg", transform: "rotate(-1.5deg)" }}>
            <div className="flex items-baseline justify-between border-b-2 border-[var(--s-ink)] pb-2">
              <p className="display text-lg font-bold">Report card, Term 3</p>
              <p className="text-xs s-muted">Example</p>
            </div>
            <p className="mt-2 text-sm">Aisha Nansubuga, S2 East</p>
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-left text-xs s-muted"><th className="font-medium">Subject</th><th className="font-medium">Mark</th><th className="font-medium">Grade</th></tr></thead>
              <tbody className="leading-7">
                {[["English", 78, "B"], ["Mathematics", 84, "A"], ["Biology", 71, "B"], ["History", 66, "C"], ["Luganda", 88, "A"]].map(([s, m, g]) => (
                  <tr key={s}><td>{s}</td><td className="tabular-nums">{m}</td><td className="font-semibold">{g}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-sm"><span className="s-muted">Class teacher:</span> Steady progress. Keep reading every evening.</p>
          </article>

          <div className="arrive arrive-2 relative -mt-5 ml-auto mr-1 w-60 sm:absolute sm:mt-0 sm:mr-0 sm:bottom-0 rounded-xl bg-[var(--s-green-deep)] p-4 text-white shadow-xl sm:-right-8" style={{ ["--r" as string]: "2deg", transform: "rotate(2deg)" }}>
            <p className="text-xs text-[#a9cdb9]">Fee payment received</p>
            <p className="display mt-1 text-2xl font-bold tabular-nums">UGX 450,000</p>
            <p className="mt-1 text-xs text-[#d3e6da]">Paid with MTN MoMo. Balance for Term 3: UGX 0</p>
          </div>

          <div className="arrive arrive-3 relative -mt-3 ml-1 max-w-[15.5rem] sm:absolute sm:mt-0 sm:ml-0 sm:bottom-6 sm:-left-8 rounded-2xl rounded-bl-sm border border-[var(--s-line)] bg-[var(--s-wash)] px-4 py-3 text-sm shadow-lg">
            <p className="text-xs s-muted">SMS</p>
            Mutundwe Hill School: Aisha was marked absent today. Please contact the school if this is unexpected.
          </div>
        </div>
      </section>

      {/* A term is a real sequence, so it is numbered. */}
      <section id="term" className="border-y border-[var(--s-line)] bg-[var(--s-wash)]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="display max-w-2xl text-3xl font-bold leading-tight sm:text-4xl">From the first application to promotion day</h2>
          <p className="s-muted mt-3 max-w-2xl text-lg">Each step hands its work to the next, so nobody types a pupil&apos;s details twice.</p>
          <ol className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {TERM.map((t, i) => (
              <li key={t.title} className="flex gap-4">
                <span className="display mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-[var(--s-green)] text-lg font-bold text-[var(--s-link)]">{i + 1}</span>
                <div><h3 className="display text-xl font-bold">{t.title}</h3><p className="s-muted mt-1 leading-7">{t.text}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="modules" className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="display max-w-2xl text-3xl font-bold leading-tight sm:text-4xl">Everyone at school signs in to the same place</h2>
        <p className="s-muted mt-3 max-w-2xl text-lg">One account works across every school a person belongs to, and each person only sees what their role allows.</p>
        <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-[var(--s-line)] bg-[var(--s-line)] sm:grid-cols-2 lg:grid-cols-4">
          {PEOPLE.map((p) => (
            <div key={p.who} className="bg-[var(--s-card)] p-6">
              <h3 className="display text-lg font-bold">{p.who}</h3>
              <ul className="mt-4 space-y-2.5 text-[0.95rem] leading-6">
                {p.does.map((d) => <li key={d} className="flex gap-2"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--s-green)]" />{d}</li>)}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-8 leading-7"><span className="font-semibold">Also for the people who keep the school running: </span><span className="s-muted">{OPS.join(", ")}.</span></p>
      </section>

      <section id="fees" className="bg-[var(--s-green-deep)] text-white">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 lg:grid-cols-2">
          <div>
            <h2 className="display text-3xl font-bold leading-tight sm:text-4xl">School fees that reconcile themselves</h2>
            <p className="mt-4 max-w-xl text-lg leading-8 text-[#d3e6da]">
              Parents pay from their phone with MTN MoMo or Airtel Money. EDUCOM matches each payment to the right invoice,
              issues the receipt and holds the money in escrow until it is settled to the school.
            </p>
          </div>
          <dl className="grid gap-6 sm:grid-cols-2">
            {[
              ["No manual matching", "The provider confirms each payment and EDUCOM clears it against the invoice."],
              ["Books that balance", "Every shilling is a double-entry ledger line. Balances are calculated, never typed."],
              ["Cash and bank too", "The bursar records over-the-counter payments with a receipt number."],
              ["Clear balances", "Parents see what is owed per term, per child, before they pay."],
            ].map(([t, d]) => (
              <div key={t} className="border-t border-[#3d6a55] pt-4"><dt className="font-semibold">{t}</dt><dd className="mt-1 text-sm leading-6 text-[#bcd5c7]">{d}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      <section id="safety" className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="display max-w-2xl text-3xl font-bold leading-tight sm:text-4xl">Built for a place where children are online</h2>
        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {SAFETY.map((x) => <div key={x.title}><h3 className="display text-lg font-bold">{x.title}</h3><p className="s-muted mt-2 leading-7">{x.text}</p></div>)}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5">
        <div className="grid items-center gap-10 rounded-3xl border border-[var(--s-line)] p-5 sm:p-12 lg:grid-cols-2">
          <div>
            <h2 className="display text-3xl font-bold leading-tight">Connect your own systems</h2>
            <p className="s-muted mt-3 text-lg leading-8">A gate scanner that marks registers, an accounting package that reads fee payments, a school website that shows announcements. Your admin makes a key, picks what it may do, and revokes it any time.</p>
            <div className="mt-6 flex flex-wrap gap-3"><Link href="/developers" className="s-btn">Developer API</Link><Link href="/docs/api" className="s-btn-quiet">Read the API reference</Link></div>
          </div>
          <pre className="code overflow-x-auto rounded-xl bg-[var(--s-code)] p-5 text-[#d7e4dc]"><code>{`const res = await students.listStudents({ classId: "…" });

{
  "students": [
    { "firstName": "Aisha", "lastName": "Nansubuga",
      "class": { "name": "S2 East" }, "status": "active" }
  ],
  "page": { "limit": 50, "offset": 0, "total": 412 }
}`}</code></pre>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pt-20 text-center">
        <h2 className="display mx-auto max-w-3xl text-4xl font-extrabold leading-tight sm:text-5xl">See your own school in EDUCOM</h2>
        <p className="s-muted mx-auto mt-4 max-w-xl text-lg">Tell us about your school and we&apos;ll set up a demo with your classes and fee structure.</p>
        <div className="mt-8 flex justify-center gap-3"><Link href="/contact" className="s-btn">Book a demo</Link><Link href="/pricing" className="s-btn-quiet">Pricing</Link></div>
      </section>
    </>
  );
}
