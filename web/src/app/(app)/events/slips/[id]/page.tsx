import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { idParam } from "@/lib/ids";
import { streamLabel, streamsOf, todayUG, visibleStreamIds } from "@/lib/queries";
import { slipOpen, slipTally } from "@/lib/parent-requests";
import { slipLearners } from "@/lib/slips";
import { PrintButton } from "@/components/print-button";
import { CloseSlip } from "../forms";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Permission slip") };
}

/** Who answered a slip, yes or no, signed by whom and when (C-EDU-038). */
export default async function Slip({ params }: PageProps<"/events/slips/[id]">) {
  const { t } = await getT();
  const ctx = await requirePage("announce.send");
  const id = idParam((await params).id);
  const slip = await db.query.permissionSlips.findFirst({ where: and(eq(s.permissionSlips.id, id), eq(s.permissionSlips.schoolId, ctx.school.id)) });
  if (!slip) notFound();
  const visible = await visibleStreamIds(ctx);
  if (visible && (!slip.streamId || !visible.includes(slip.streamId))) notFound();
  const [learners, answers, streams] = await Promise.all([slipLearners(slip), db.select().from(s.slipAnswers).where(eq(s.slipAnswers.slipId, slip.id)), streamsOf(ctx.school.id)]);
  const by = new Map(answers.map((a) => [a.studentId, a]));
  const tv = slipTally(answers.filter((a) => learners.some((l) => l.id === a.studentId)), learners.length);
  const open = slipOpen(slip, todayUG());
  const st = streams.find((x) => x.id === slip.streamId);
  return (
    <div className="space-y-6">
      <div className="print:hidden"><Link href="/events/slips" className="text-sm text-stone-500">{t("← Permission slips")}</Link></div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="h1">{slip.title}</h1><p className="muted">{st ? streamLabel(st) : t("Whole school")}{" "}{t("· answer by")}{" "}{slip.dueOn}{slip.cost ? ` · ${slip.cost}` : ""}{open ? "" : t(" · closed")}</p></div>
        <div className="flex gap-2 print:hidden">{open && <CloseSlip id={slip.id} />}<PrintButton /></div>
      </div>
      <p className="card whitespace-pre-wrap text-sm">{slip.details}</p>
      <p className="text-sm"><b>{tv.yes}</b>{" "}{t("yes ·")}{" "}<b>{tv.no}</b>{" "}{t("no ·")}{" "}<b>{tv.waiting}</b>{" "}{t("still to answer")}</p>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("Learner")}</th><th>{t("Answer")}</th><th>{t("Signed by")}</th><th>{t("When")}</th><th>{t("Note")}</th></tr></thead>
          <tbody>{learners.map((l) => { const a = by.get(l.id); return (
            <tr key={l.id}>
              <td>{l.lastName}, {l.firstName} <span className="font-mono text-xs text-stone-500">{l.studentNo}</span></td>
              <td className={a?.answer === "yes" ? "text-green-700" : a?.answer === "no" ? "text-red-700" : "text-stone-400"}>{a ? (a.answer === "yes" ? t("Yes") : "No") : t("Not yet")}</td>
              <td className="text-sm">{a?.signedName ?? ""}</td>
              <td className="whitespace-nowrap text-xs">{a?.answeredAt.toLocaleString("en-GB", { timeZone: "Africa/Kampala" }) ?? ""}</td>
              <td className="text-sm">{a?.note ?? ""}</td>
            </tr>
          ); })}</tbody>
        </table>
      </div>
    </div>
  );
}
