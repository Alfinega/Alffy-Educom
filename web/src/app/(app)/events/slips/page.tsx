import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { streamLabel, streamsOf, todayUG, visibleStreamIds } from "@/lib/queries";
import { slipOpen } from "@/lib/parent-requests";
import { SlipForm } from "./forms";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Permission slips") };
}

/** Permission slips staff send to parents, with how many have answered (C-EDU-038). */
export default async function Slips() {
  const { t } = await getT();
  const ctx = await requirePage("announce.send");
  const [streams, visible] = await Promise.all([streamsOf(ctx.school.id), visibleStreamIds(ctx)]);
  const mine = visible ? streams.filter((x) => visible.includes(x.id)) : streams;
  const today = todayUG();
  const [slips, events] = await Promise.all([
    db.select().from(s.permissionSlips).where(eq(s.permissionSlips.schoolId, ctx.school.id)).orderBy(desc(s.permissionSlips.createdAt)).limit(50),
    db.select({ id: s.schoolEvents.id, title: s.schoolEvents.title, startsAt: s.schoolEvents.startsAt }).from(s.schoolEvents)
      .where(and(eq(s.schoolEvents.schoolId, ctx.school.id), isNull(s.schoolEvents.cancelledAt), gte(s.schoolEvents.startsAt, new Date()))).orderBy(s.schoolEvents.startsAt).limit(50),
  ]);
  const shown = visible ? slips.filter((x) => x.streamId && visible.includes(x.streamId)) : slips;
  const counts = shown.length ? await db.select({ slipId: s.slipAnswers.slipId, yes: sql<number>`count(*) filter (where ${s.slipAnswers.answer} = 'yes')::int`, no: sql<number>`count(*) filter (where ${s.slipAnswers.answer} = 'no')::int` })
    .from(s.slipAnswers).where(inArray(s.slipAnswers.slipId, shown.map((x) => x.id))).groupBy(s.slipAnswers.slipId) : [];
  const by = new Map(counts.map((c) => [c.slipId, c]));
  return (
    <div className="space-y-6">
      <div><Link href="/events" className="text-sm text-stone-500">{t("← Events calendar")}</Link>
        <h1 className="h1">{t("Permission slips")}</h1>
        <p className="muted">{t("Ask parents to agree to a trip or activity. Each parent answers yes or no for their child and signs by typing their name.")}</p></div>
      <SlipForm classes={mine.map((x) => ({ id: x.id, label: streamLabel(x) }))} events={events.map((e) => ({ id: e.id, label: `${e.title}, ${e.startsAt.toLocaleDateString("en-GB", { timeZone: "Africa/Kampala" })}` }))} allowWhole={!visible} today={today} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("Slip")}</th><th>{t("For")}</th><th>{t("Answer by")}</th><th>{t("Yes")}</th><th>{t("No")}</th><th /></tr></thead>
          <tbody>
            {shown.map((x) => { const c = by.get(x.id); const st = streams.find((y) => y.id === x.streamId); return (
              <tr key={x.id}>
                <td>{x.title}</td><td className="text-sm">{st ? streamLabel(st) : t("Whole school")}</td>
                <td className="text-sm">{x.dueOn}{!slipOpen(x, today) && <span className="text-stone-500">{" "}{t("(closed)")}</span>}</td>
                <td className="tabular-nums">{c?.yes ?? 0}</td><td className="tabular-nums">{c?.no ?? 0}</td>
                <td><Link className="text-sm text-brand-700 underline" href={`/events/slips/${x.id}`}>{t("Answers")}</Link></td>
              </tr>
            ); })}
            {!shown.length && <tr><td colSpan={6} className="py-8 text-center text-stone-500">{t("No slips yet.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
