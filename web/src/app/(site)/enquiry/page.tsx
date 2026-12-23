import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/lib/i18n";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { INQUIRY_TOPICS } from "@/lib/site-replies";
import { sendInquiry } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Contact us"), description: t("Ask the EDUCOM team anything: pricing, partnerships, support or a general question.") };
}

export default async function Enquiry() {
  const { t } = await getT();
  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 pt-16 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <h1 className="display text-[2.6rem] font-extrabold leading-[1.05] sm:text-5xl">{t("Talk to us")}</h1>
        <p className="s-muted mt-5 max-w-md text-lg leading-8">{t("A question about pricing, a partnership idea, or help for your school? Send us a message and a real person will reply, usually within two working days.")}</p>
        <dl className="mt-10 space-y-5">
          <div><dt className="font-semibold">{t("Already using EDUCOM?")}</dt><dd className="s-muted mt-1">{t("Choose “Help for my school” and our support team will pick it up first.")}</dd></div>
          <div><dt className="font-semibold">{t("Want to see it working?")}</dt><dd className="s-muted mt-1"><Link href="/contact" className="underline hover:text-[var(--s-link)]">{t("Book a free demo")}</Link> {t("with your own classes and fee structure.")}</dd></div>
          <div><dt className="font-semibold">{t("Prefer email?")}</dt><dd className="s-muted mt-1"><a href="mailto:contact@alfinega.com" className="underline hover:text-[var(--s-link)]">contact@alfinega.com</a></dd></div>
        </dl>
      </div>
      <ActionForm action={sendInquiry} resetOnSuccess className="space-y-4 rounded-3xl border border-[var(--s-line)] p-5 sm:p-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="mb-1 block text-sm font-medium" htmlFor="name">{t("Your name")}</label><input id="name" name="name" className="s-field" autoComplete="name" required /><FormFieldError name="name" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="email">{t("Email")}</label><input id="email" name="email" type="email" className="s-field" autoComplete="email" required /><FormFieldError name="email" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="phone">{t("Phone (optional)")}</label><input id="phone" name="phone" type="tel" className="s-field" autoComplete="tel" placeholder="+256 7…" /></div>
          <div><label className="mb-1 block text-sm font-medium" htmlFor="organisation">{t("School or organisation (optional)")}</label><input id="organisation" name="organisation" className="s-field" autoComplete="organization" /></div>
        </div>
        <div><label className="mb-1 block text-sm font-medium" htmlFor="topic">{t("What is it about?")}</label>
          <select id="topic" name="topic" className="s-field" defaultValue="" required><option value="" disabled>{t("Choose")}</option>{Object.keys(INQUIRY_TOPICS).map((k) => <option key={k} value={k}>{t(k)}</option>)}</select><FormFieldError name="topic" /></div>
        <div><label className="mb-1 block text-sm font-medium" htmlFor="message">{t("Your message")}</label><textarea id="message" name="message" rows={6} className="s-field" required placeholder={t("Tell us what you'd like to know.")} /><FormFieldError name="message" /></div>
        <div aria-hidden className="hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <Submit className="s-btn w-full sm:w-auto">{t("Send message")}</Submit>
      </ActionForm>
    </div>
  );
}
