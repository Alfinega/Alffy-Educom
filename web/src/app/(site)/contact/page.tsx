import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/lib/i18n";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { requestDemo } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Book a demo"), description: t("Book an EDUCOM demo for your school.") };
}

export default async function Contact() {
  const { t } = await getT();
  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 pt-16 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <h1 className="display text-[2.6rem] font-extrabold leading-[1.05] sm:text-5xl">{t("Book a demo")}</h1>
        <p className="s-muted mt-5 max-w-md text-lg leading-8">{t("Tell us about your school. We'll reply within two working days to agree a time, and show EDUCOM with your own classes and fee structure.")}</p>
        <dl className="mt-10 space-y-5">
          <div><dt className="font-semibold">{t("Takes about 45 minutes")}</dt><dd className="s-muted mt-1">{t("Online or in person, whichever suits your team.")}</dd></div>
          <div><dt className="font-semibold">{t("Bring your bursar")}</dt><dd className="s-muted mt-1">{t("Fees and mobile money are where most schools save time first.")}</dd></div>
          <div><dt className="font-semibold">{t("Just have a question?")}</dt><dd className="s-muted mt-1"><Link href="/enquiry" className="underline hover:text-[var(--s-link)]">{t("Send us a message")}</Link> {t("instead.")}</dd></div>
        </dl>
      </div>
      <ActionForm action={requestDemo} resetOnSuccess className="space-y-4 rounded-3xl border border-[var(--s-line)] p-5 sm:p-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="mb-1 block text-sm font-medium" htmlFor="name">{t("Your name")}</label><input id="name" name="name" className="s-field" autoComplete="name" required /><FormFieldError name="name" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="role">{t("Your role")}</label>
            <select id="role" name="role" className="s-field" defaultValue=""><option value="">{t("Choose")}</option><option value="Head teacher">{t("Head teacher")}</option><option value="Director or owner">{t("Director or owner")}</option><option value="Bursar">{t("Bursar")}</option><option value="Deputy or director of studies">{t("Deputy or director of studies")}</option><option value="Teacher">{t("Teacher")}</option><option value="Other">{t("Other")}</option></select></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="email">{t("Email")}</label><input id="email" name="email" type="email" className="s-field" autoComplete="email" required /><FormFieldError name="email" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="phone">{t("Phone (optional)")}</label><input id="phone" name="phone" type="tel" className="s-field" autoComplete="tel" placeholder="+256 7…" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="school">{t("School name")}</label><input id="school" name="school" className="s-field" autoComplete="organization" required /><FormFieldError name="school" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="students">{t("Number of students")}</label><input id="students" name="students" type="number" min={1} inputMode="numeric" className="s-field" /><FormFieldError name="students" /></div>
        </div>
        <div><label className="mb-1 block text-sm font-medium" htmlFor="message">{t("Anything we should know? (optional)")}</label><textarea id="message" name="message" rows={4} className="s-field" placeholder={t("For example: we board, we have two campuses, we use spreadsheets for fees today.")} /></div>
        <div aria-hidden className="hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <Submit className="s-btn w-full sm:w-auto">{t("Request a demo")}</Submit>
      </ActionForm>
    </div>
  );
}
