import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Pricing", description: "EDUCOM pricing for Ugandan schools: priced per school by number of pupils, with every module included." };

const INCLUDED = [
  "Every module: admissions to promotion, fees, HR and payroll, transport, hostel, library",
  "Unlimited staff, parent and student accounts",
  "Mobile money fee collection with MTN MoMo and Airtel Money",
  "Developer API keys",
  "Setup help: we import your pupils, classes and fee structure from spreadsheets",
];

const FAQ = [
  ["Why is there no price list yet?", "We're agreeing plans with our first schools in Uganda. Until then we quote each school directly, based on how many pupils you have and whether you board."],
  ["Do parents pay anything to use it?", "No. Parents and students sign in for free. Mobile money providers charge their normal fees on payments."],
  ["What does setup involve?", "Send us your class lists and fee structure as spreadsheets. We load them, then train your bursar and teachers in a short session."],
  ["Can we try it first?", "Yes. Book a demo and we'll show EDUCOM with your own classes before you decide."],
];

export default function Pricing() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-16">
      <h1 className="display max-w-3xl text-[2.6rem] font-extrabold leading-[1.05] sm:text-5xl">One price per school, every module included</h1>
      <p className="s-muted mt-5 max-w-2xl text-lg leading-8">Plans for Ugandan schools are being finalised with our first schools. Tell us your size and we&apos;ll quote you within two working days.</p>

      <div className="mt-12 grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <section className="rounded-3xl bg-[var(--s-green-deep)] p-6 text-white sm:p-10">
          <h2 className="display text-2xl font-bold">What every school gets</h2>
          <ul className="mt-6 space-y-3 leading-7">
            {INCLUDED.map((x) => <li key={x} className="flex gap-3"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--s-sun)]" />{x}</li>)}
          </ul>
          <Link href="/contact" className="mt-8 inline-flex rounded-full bg-white px-5 py-3 font-semibold text-[var(--s-green-deep)] hover:bg-[var(--s-wash)]">Get a quote for your school</Link>
        </section>
        <section className="rounded-3xl border border-[var(--s-line)] p-6 sm:p-10">
          <h2 className="display text-2xl font-bold">How we price</h2>
          <dl className="mt-6 space-y-5">
            <div><dt className="font-semibold">Number of pupils</dt><dd className="s-muted mt-1 leading-7">The main driver. A 300-pupil primary school pays less than a 2,000-pupil secondary school.</dd></div>
            <div><dt className="font-semibold">Billed per term</dt><dd className="s-muted mt-1 leading-7">In UGX, in line with when fees come in.</dd></div>
            <div><dt className="font-semibold">Groups of schools</dt><dd className="s-muted mt-1 leading-7">One login across campuses, with a price for the group.</dd></div>
          </dl>
        </section>
      </div>

      <section className="mt-20 max-w-3xl">
        <h2 className="display text-3xl font-bold">Questions schools ask</h2>
        <dl className="mt-8 divide-y divide-[var(--s-line)] border-y border-[var(--s-line)]">
          {FAQ.map(([q, a]) => <div key={q} className="py-5"><dt className="font-semibold">{q}</dt><dd className="s-muted mt-2 leading-7">{a}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
