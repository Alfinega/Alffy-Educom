import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { classPractice } from "@/lib/practice";
import { errorMessage } from "@/lib/app-api";
import { fill, tMessage } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dateLocale } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Class practice") };
}

/** For a teacher: each student's practice in one class they teach (C-EDU-118). */
export default async function ClassPractice({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { t, locale } = await getT();
  const ctx = await requirePage("learning.teach");
  const back = <Link href="/lab/practice" className="text-sm text-stone-500">{t("← Subject practice")}</Link>;
  let v: Awaited<ReturnType<typeof classPractice>>;
  try { v = await classPractice(ctx, (await searchParams).c ?? ""); } catch (e) { return <div className="space-y-2">{back}<p>{tMessage(t, errorMessage(e))}</p></div>; }
  const day = new Intl.DateTimeFormat(dateLocale(locale), { dateStyle: "medium", timeZone: "Africa/Kampala" });
  return (
    <div className="space-y-4">
      <div>{back}<h1 className="h1">{v.className}</h1><p className="muted">{fill(t("%s of %s students have practised."), v.active, v.rows.length)}</p></div>
      {v.rows.length ? (
        <div className="card overflow-x-auto p-0"><table className="table" data-testid="class-practice"><thead><tr><th>{t("Student")}</th><th className="text-right">{t("Questions right")}</th><th className="text-right">{t("Points")}</th><th className="text-right">{t("Tries")}</th><th>{t("Last practised")}</th></tr></thead>
          <tbody>{v.rows.map((r) => <tr key={r.userId}><td>{r.name}</td><td className="text-right tabular-nums">{r.solved}</td><td className="text-right tabular-nums">{r.points}</td><td className="text-right tabular-nums">{r.tries}</td><td>{r.lastAt ? day.format(r.lastAt) : t("Not yet")}</td></tr>)}</tbody></table></div>
      ) : <p className="muted">{t("No students with a sign-in in this class yet.")}</p>}
    </div>
  );
}
