import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { requestDemo } from "./actions";

export const metadata: Metadata = { title: "Book a demo", description: "Book an EDUCOM demo for your school." };

export default function Contact() {
  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 pt-16 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <h1 className="display text-[2.6rem] font-extrabold leading-[1.05] sm:text-5xl">Book a demo</h1>
        <p className="s-muted mt-5 max-w-md text-lg leading-8">Tell us about your school. We&apos;ll reply within two working days to agree a time, and show EDUCOM with your own classes and fee structure.</p>
        <dl className="mt-10 space-y-5">
          <div><dt className="font-semibold">Takes about 45 minutes</dt><dd className="s-muted mt-1">Online or in person, whichever suits your team.</dd></div>
          <div><dt className="font-semibold">Bring your bursar</dt><dd className="s-muted mt-1">Fees and mobile money are where most schools save time first.</dd></div>
          <div><dt className="font-semibold">Just have a question?</dt><dd className="s-muted mt-1"><Link href="/enquiry" className="underline hover:text-[var(--s-link)]">Send us a message</Link> instead.</dd></div>
        </dl>
      </div>
      <ActionForm action={requestDemo} resetOnSuccess className="space-y-4 rounded-3xl border border-[var(--s-line)] p-5 sm:p-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="mb-1 block text-sm font-medium" htmlFor="name">Your name</label><input id="name" name="name" className="s-field" autoComplete="name" required /><FormFieldError name="name" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="role">Your role</label>
            <select id="role" name="role" className="s-field" defaultValue=""><option value="">Choose</option><option>Head teacher</option><option>Director or owner</option><option>Bursar</option><option>Deputy or director of studies</option><option>Teacher</option><option>Other</option></select></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="email">Email</label><input id="email" name="email" type="email" className="s-field" autoComplete="email" required /><FormFieldError name="email" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="phone">Phone (optional)</label><input id="phone" name="phone" type="tel" className="s-field" autoComplete="tel" placeholder="+256 7…" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="school">School name</label><input id="school" name="school" className="s-field" autoComplete="organization" required /><FormFieldError name="school" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="students">Number of students</label><input id="students" name="students" type="number" min={1} inputMode="numeric" className="s-field" /><FormFieldError name="students" /></div>
        </div>
        <div><label className="mb-1 block text-sm font-medium" htmlFor="message">Anything we should know? (optional)</label><textarea id="message" name="message" rows={4} className="s-field" placeholder="For example: we board, we have two campuses, we use spreadsheets for fees today." /></div>
        <div aria-hidden className="hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <Submit className="s-btn w-full sm:w-auto">Request a demo</Submit>
      </ActionForm>
    </div>
  );
}
