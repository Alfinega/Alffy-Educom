import { PageHero } from "@/components/page-hero";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavbar } from "@/components/site-navbar";

export const metadata = {
  title: "Safety & compliance — Alffy Educom",
  description:
    "How Alffy Educom protects minors, data and money: moderation, authentication, failsafes and global compliance.",
};

const layers = [
  {
    title: "Automated hash matching",
    body: "Every upload is checked against CSAM, malware and blacklist databases — instant block and escalation on match.",
  },
  {
    title: "AI content analysis",
    body: "Image, video, text and audio screening for nudity, violence, hate speech and grooming patterns.",
  },
  {
    title: "Context analysis",
    body: "Age-appropriateness, curriculum fit, seller verification and academic-integrity checks.",
  },
  {
    title: "Community signals",
    body: "Report thresholds, engagement anomalies and seller trust scoring surface abuse patterns early.",
  },
  {
    title: "Human review",
    body: "Flagged items, appeals and edge cases land in a documented moderation queue with action history.",
  },
];

const compliance = [
  { reg: "GDPR / UK GDPR", region: "Europe & UK", note: "Residency, erasure, breach notification" },
  { reg: "FERPA", region: "United States", note: "Education records and parental rights" },
  { reg: "COPPA", region: "United States", note: "Under-13s need verifiable parental consent" },
  { reg: "PIPL", region: "China", note: "Personal data remains in China" },
  { reg: "DPDP Act", region: "India", note: "Consent and purpose limitation" },
  { reg: "LGPD", region: "Brazil", note: "Brazilian data protection" },
  { reg: "PIPEDA", region: "Canada", note: "Commercial privacy obligations" },
  { reg: "Privacy Act", region: "Australia", note: "Australian Privacy Principles" },
  { reg: "242-FZ", region: "Russia", note: "Localisation of citizens' data" },
  { reg: "POPIA", region: "South Africa", note: "Protection of personal information" },
];

const auth = [
  {
    title: "Multi-factor authentication",
    body: "Email and SMS codes, authenticator apps, SSO, QR login, biometrics, magic links and backup codes — configurable per institution, always enforced for privileged accounts.",
  },
  {
    title: "Encryption everywhere",
    body: "AES-256 at rest for sensitive records, mandatory modern TLS in transit, and end-to-end encrypted chat the servers cannot read.",
  },
  {
    title: "Zero-trust sessions",
    body: "Every request verified, device fingerprinting, concurrent-session limits, brute-force backoff, impossible-travel freezes and automatic lockout on token replay.",
  },
  {
    title: "Exam failsafes",
    body: "Answers auto-save every 30 seconds locally and remotely, disconnected sessions are held open, disrupted exams earn automatic time compensation, and submissions are write-once — unmodifiable by anyone.",
  },
];

export default function Safety() {
  return (
    <div className="flex min-h-full flex-col bg-white font-sans dark:bg-black">
      <SiteNavbar />
      <main className="flex-1">
        <PageHero
          eyebrow="Safety & compliance"
          title="Child safety is non-negotiable"
          lede="Moderation that cannot be bypassed, authentication that assumes attack, and compliance with the strictest regimes on Earth — safety is structural, not a feature toggle."
        />
        <div className="mx-auto max-w-6xl px-6 pb-20">
          <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Five layers of content review
          </h2>
          <ol className="mt-6 space-y-4">
            {layers.map((l, i) => (
              <li
                key={l.title}
                className="flex gap-4 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">
                    {l.title}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                    {l.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 rounded-xl bg-zinc-100 p-4 text-sm text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
            Any teacher can trigger an instant safeguarding escalation, and
            content is gated by age classification — under 13, 13–17 and 18+.
          </p>

          <h2 className="mt-16 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Authentication & data protection
          </h2>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {auth.map((a) => (
              <article
                key={a.title}
                className="rounded-2xl bg-zinc-50 p-6 dark:bg-zinc-950"
              >
                <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  {a.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                  {a.body}
                </p>
              </article>
            ))}
          </div>

          <h2 className="mt-16 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Compliance coverage
          </h2>
          <div className="mt-6 overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full min-w-xl text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800">
                  <th className="px-5 py-3 font-semibold text-zinc-900 dark:text-zinc-50">
                    Regulation
                  </th>
                  <th className="px-5 py-3 font-semibold text-zinc-900 dark:text-zinc-50">
                    Region
                  </th>
                  <th className="px-5 py-3 font-semibold text-zinc-900 dark:text-zinc-50">
                    Key requirement
                  </th>
                </tr>
              </thead>
              <tbody>
                {compliance.map((c) => (
                  <tr
                    key={c.reg}
                    className="border-b border-zinc-100 last:border-0 dark:border-zinc-900"
                  >
                    <td className="px-5 py-3 font-medium text-zinc-900 dark:text-zinc-50">
                      {c.reg}
                    </td>
                    <td className="px-5 py-3 text-zinc-600 dark:text-zinc-400">
                      {c.region}
                    </td>
                    <td className="px-5 py-3 text-zinc-600 dark:text-zinc-400">
                      {c.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
