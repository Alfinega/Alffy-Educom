import Link from "next/link";
import { PageHero } from "@/components/page-hero";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavbar } from "@/components/site-navbar";

export const metadata = {
  title: "Pricing — Alffy Educom",
  description:
    "Five subscription tiers for institutions of every size, from free trial to national enterprise.",
};

const tiers = [
  {
    name: "Trial",
    price: "Free",
    period: "14–30 days",
    features: ["50–100 students", "10–20 staff", "Core modules", "No card required"],
    cta: "Start trial",
    featured: false,
  },
  {
    name: "Basic",
    price: "$25–50",
    period: "per month",
    features: ["200–500 students", "30–50 staff", "Core academic modules", "Email support"],
    cta: "Choose Basic",
    featured: false,
  },
  {
    name: "Standard",
    price: "$75–120",
    period: "per month",
    features: ["500–2,000 students", "50–200 staff", "Full academic suite", "Marketplace access", "Priority support"],
    cta: "Choose Standard",
    featured: true,
  },
  {
    name: "Premium",
    price: "$200–350",
    period: "per month",
    features: ["2,000+ students", "Unlimited staff", "Everything in Standard", "Advanced analytics", "Dedicated support"],
    cta: "Choose Premium",
    featured: false,
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "annual agreement",
    features: ["Unlimited scale", "Multi-campus & national", "Data residency options", "SSO & integrations", "Service-level agreement"],
    cta: "Contact sales",
    featured: false,
  },
];

const faqs = [
  {
    q: "How does billing work?",
    a: "Subscriptions renew automatically with dunning retries before any suspension. Cancelled subscriptions are retained for tax and audit records.",
  },
  {
    q: "Are there transaction fees?",
    a: "Marketplace sales carry a platform fee that varies by seller tier — individual creators, verified educators, institutions and publishers each have their own rate. Platform-produced content carries no fee.",
  },
  {
    q: "Which payment methods are supported?",
    a: "Cards, mobile money, bank transfer and wallet balance — with availability per region subject to local licensing.",
  },
  {
    q: "Can we start small and grow?",
    a: "Yes. Tiers gate modules per subscription, so a school can start on Trial or Basic and move up as enrolment grows — data and configuration carry over.",
  },
];

export default function Pricing() {
  return (
    <div className="flex min-h-full flex-col bg-white font-sans dark:bg-black">
      <SiteNavbar />
      <main className="flex-1">
        <PageHero
          eyebrow="Pricing"
          title="Priced for a village school and a nation"
          lede="Five tiers with per-tier feature gating. Start free, scale to unlimited — every tier includes the safety and compliance foundations."
        />
        <div className="mx-auto max-w-6xl px-6 pb-20">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {tiers.map((t) => (
              <article
                key={t.name}
                className={`flex flex-col rounded-2xl border p-7 ${
                  t.featured
                    ? "border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-600 dark:bg-indigo-950/30"
                    : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  {t.name}
                </h2>
                <p className="mt-2">
                  <span className="text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {t.price}
                  </span>{" "}
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">
                    {t.period}
                  </span>
                </p>
                <ul className="mt-5 flex-1 space-y-2.5">
                  {t.features.map((f) => (
                    <li
                      key={f}
                      className="flex gap-2 text-sm text-zinc-700 dark:text-zinc-300"
                    >
                      <span className="text-indigo-600 dark:text-indigo-400">
                        ✓
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/signin"
                  className={`mt-6 rounded-full px-5 py-2.5 text-center text-sm font-medium transition-colors ${
                    t.featured
                      ? "bg-indigo-600 text-white hover:bg-indigo-500"
                      : "border border-zinc-300 text-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-900"
                  }`}
                >
                  {t.cta}
                </Link>
              </article>
            ))}
          </div>
          <h2 className="mt-20 text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Questions, answered
          </h2>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {faqs.map((f) => (
              <article key={f.q}>
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">
                  {f.q}
                </h3>
                <p className="mt-1 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                  {f.a}
                </p>
              </article>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
