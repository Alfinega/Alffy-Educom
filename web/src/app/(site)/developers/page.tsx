import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/lib/i18n";
import { API_SCOPES, SCOPE_IDS } from "@/lib/api-scopes";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Developer API"), description: t("Connect your systems to EDUCOM with ConnectRPC (recommended) or REST: students, results, attendance, fees, timetable and announcements.") };
}

const USES = [
  { title: "Gate and biometric scanners", text: "Mark the morning register automatically. Parents still get the absence SMS." },
  { title: "Accounting packages", text: "Pull cleared fee payments and invoice balances into your books every night." },
  { title: "School websites and noticeboards", text: "Show the latest announcements and the timetable on your own site or a screen in the staffroom." },
  { title: "Ministry and board reports", text: "Export enrolment and published results in the shape your report needs." },
];

const STEPS = [
  { title: "Make a key", text: "An Institution Admin opens Developer API in EDUCOM, names the key and ticks what it may do." },
  { title: "Copy it once", text: "EDUCOM shows the key one time and keeps only a fingerprint. Store it in your system's secrets." },
  { title: "Call the API", text: "Send it as a Bearer token. Every key belongs to one school and is limited to 120 requests a minute." },
];

export default async function Developers() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-6xl px-5 pt-16">
      <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-end">
        <div>
          <h1 className="display text-[2.6rem] font-extrabold leading-[1.05] sm:text-5xl">{t("Build on your school's data")}</h1>
          <p className="s-muted mt-5 max-w-xl text-lg leading-8">{t("A ConnectRPC API for students, published results, attendance, fees, timetables and announcements. Call it with plain JSON over HTTPS, or generate typed clients for web, Android and iOS from one .proto file. Prefer REST? The same data is at /api/v1, with an OpenAPI file. Keys are made by the school, scoped to what they need, and can be revoked in one click.")}</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link href="/docs/api" className="s-btn">{t("Read the API reference")}</Link><a href="/api/rpc/educom.proto" className="s-btn-quiet">{t("Download educom.proto")}</a><Link href="/docs/api#rest" className="s-btn-quiet">{t("REST and OpenAPI")}</Link></div>
        </div>
        <pre className="code overflow-x-auto rounded-xl bg-[var(--s-code)] p-5 text-[#d7e4dc]"><code>{`curl https://educom.alfinega.com/api/rpc/\\
educom.v1.AttendanceService/MarkAttendance \\
  -H "Authorization: Bearer $EDUCOM_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "classId": "…", "date": "2026-12-14",
        "marks": [{ "studentId": "…", "status": "present" }] }'`}</code></pre>
      </div>

      <section className="mt-20">
        <h2 className="display text-3xl font-bold">{t("What schools connect")}</h2>
        <div className="mt-8 grid gap-8 sm:grid-cols-2">
          {USES.map((u) => <div key={u.title} className="border-t-2 border-[var(--s-ink)] pt-4"><h3 className="display text-xl font-bold">{t(u.title)}</h3><p className="s-muted mt-2 leading-7">{t(u.text)}</p></div>)}
        </div>
      </section>

      <section className="mt-20 rounded-3xl bg-[var(--s-wash)] p-6 sm:p-12">
        <h2 className="display text-3xl font-bold">{t("Getting a key")}</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {STEPS.map((x, i) => (
            <li key={x.title} className="flex gap-4">
              <span className="display grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--s-green)] text-lg font-bold text-white">{i + 1}</span>
              <div><h3 className="font-semibold">{t(x.title)}</h3><p className="s-muted mt-1 leading-7">{t(x.text)}</p></div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-20 grid gap-10 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 className="display text-3xl font-bold">{t("Scopes")}</h2>
          <p className="s-muted mt-3 leading-7">{t("A key can only do what its scopes allow, and never more than the person who made it can do in EDUCOM. If that person loses a permission or is restricted, the key loses it too.")}</p>
        </div>
        <table className="w-full text-left text-[0.95rem]">
          <thead><tr className="border-b-2 border-[var(--s-ink)]"><th className="py-2 pr-4 font-semibold">{t("Scope")}</th><th className="py-2 font-semibold">{t("Allows")}</th></tr></thead>
          <tbody>{SCOPE_IDS.map((sc) => <tr key={sc} className="border-b border-[var(--s-line)]"><td className="code py-2.5 pr-4">{sc}</td><td className="s-muted py-2.5">{t(API_SCOPES[sc].label)}</td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
