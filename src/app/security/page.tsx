import { PageHero } from "@/components/page-hero";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavbar } from "@/components/site-navbar";

export const metadata = {
  title: "Security — Alffy Educom",
  description:
    "Alffy Educom's security posture, responsible disclosure policy and compliance commitments.",
};

const practices = [
  {
    title: "Secure by construction",
    body: "Every release passes type checking, linting, dependency audit and a production build in CI. Dependencies are pinned, install scripts are allow-listed, and an SBOM ships with every build.",
  },
  {
    title: "Authentication that assumes attack",
    body: "Multi-factor authentication everywhere, phishing-resistant keys for privileged roles, brute-force backoff, impossible-travel freezes and automatic lockout on token replay.",
  },
  {
    title: "Audited to the root",
    body: "Every sensitive operation writes to an immutable, signed, externally stored audit log — one that not even platform administrators can alter or delete.",
  },
  {
    title: "Money handled like a bank",
    body: "Double-entry ledgers, segregated escrow, step-up authentication on payouts, dual approval above thresholds and daily reconciliation against providers.",
  },
  {
    title: "Children protected by default",
    body: "Non-bypassable moderation, verifiable parental consent for under-13s, server-side age gating and instant safeguarding escalation for any teacher.",
  },
];

export default function Security() {
  return (
    <div className="flex min-h-full flex-col bg-white font-sans dark:bg-black">
      <SiteNavbar />
      <main className="flex-1">
        <PageHero
          eyebrow="Security"
          title="Stronger than compliance"
          lede="We treat global standards — OWASP ASVS, NIST, ISO 27001, PCI DSS, the EU Digital Services Act — as the floor, not the ceiling. This page states our posture in public."
        />
        <div className="mx-auto max-w-6xl px-6 pb-20">
          <div className="grid gap-6 md:grid-cols-2">
            {practices.map((p) => (
              <article
                key={p.title}
                className="rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800"
              >
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  {p.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                  {p.body}
                </p>
              </article>
            ))}
          </div>
          <div className="mt-12 rounded-2xl bg-zinc-50 p-8 dark:bg-zinc-950">
            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
              Responsible disclosure
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              Found a vulnerability? Email{" "}
              <a
                href="mailto:security@alffyeducom.com"
                className="font-medium text-indigo-600 dark:text-indigo-400"
              >
                security@alffyeducom.com
              </a>{" "}
              with a description and reproduction steps. We acknowledge reports
              within 2 business days, keep you updated on remediation, and ask
              that you give us reasonable time to fix issues before any public
              disclosure. Our machine-readable policy lives at{" "}
              <a
                href="/.well-known/security.txt"
                className="font-medium text-indigo-600 dark:text-indigo-400"
              >
                /.well-known/security.txt
              </a>
              .
            </p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
