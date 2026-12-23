import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { activeYear, streamsOf, streamLabel } from "@/lib/queries";
import { AnnouncementForm } from "./forms";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Announcements") };
}

const AUD: Record<string, string> = { all: "Whole school", staff: "Staff", parents: "Parents", students: "Students", stream: "One class" };

/** Audiences a viewer may read: staff see everything; parents and students see school-wide, their group and their children's classes. */
async function visibleAudience(ctx: Awaited<ReturnType<typeof requirePage>>) {
  if (ctx.perms.has("announce.send") || ctx.roles.has("staff")) return null;
  const year = await activeYear(ctx.school.id);
  const kids = await db.selectDistinct({ id: s.students.id }).from(s.students)
    .leftJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .leftJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), or(eq(s.guardians.userId, ctx.user.id), eq(s.students.userId, ctx.user.id))));
  const streamIds = year && kids.length ? (await db.select({ id: s.enrolments.streamId }).from(s.enrolments)
    .where(and(eq(s.enrolments.yearId, year.id), inArray(s.enrolments.studentId, kids.map((k) => k.id))))).map((r) => r.id) : [];
  const groups = ["all", ...(ctx.roles.has("parent") ? ["parents"] : []), ...(ctx.roles.has("student") ? ["students"] : [])];
  return { groups, streamIds };
}

export default async function Announcements() {
  const { t } = await getT();
  const ctx = await requirePage("announce.view", "announce.send");
  requireModule(ctx, "announcements");
  const vis = await visibleAudience(ctx);
  const where = vis
    ? and(eq(s.announcements.schoolId, ctx.school.id), or(inArray(s.announcements.audience, vis.groups), and(eq(s.announcements.audience, "stream"), inArray(s.announcements.streamId, vis.streamIds.concat("00000000-0000-0000-0000-000000000000")))))
    : eq(s.announcements.schoolId, ctx.school.id);
  const [items, streams, outbox] = await Promise.all([
    db.select({ a: s.announcements, by: s.users.name }).from(s.announcements).leftJoin(s.users, eq(s.users.id, s.announcements.createdBy)).where(where).orderBy(desc(s.announcements.createdAt)).limit(50),
    streamsOf(ctx.school.id),
    ctx.perms.has("announce.send") ? db.select().from(s.outbox).where(eq(s.outbox.schoolId, ctx.school.id)).orderBy(desc(s.outbox.createdAt)).limit(30) : [],
  ]);
  const label = new Map(streams.map((x) => [x.id, streamLabel(x)]));

  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Announcements")}</h1><p className="muted">{t("School notices, with optional SMS and email.")}</p></div>
      {ctx.perms.has("announce.send") && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2"><AnnouncementForm streams={streams.map((x) => ({ id: x.id, label: streamLabel(x) }))} /></div>
          <div className="card space-y-3">
            <div className="text-xs uppercase text-stone-500">{t("SMS credits left")}</div>
            <div className="text-3xl font-semibold">{ctx.school.settings.smsCredits ?? 0}</div>
            {ctx.perms.has("settings.manage") && <Link className="btn-secondary btn-sm" href="/billing#sms">{t("Buy SMS credits")}</Link>}
            <p className="text-xs text-stone-500">{t("Sandbox mode: messages are recorded and marked sent, but no SMS provider is connected yet.")}</p>
          </div>
        </div>
      )}
      <div className="space-y-3">
        {items.map(({ a, by }) => (
          <article key={a.id} className="card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{a.title}</h2>
              <div className="flex gap-1">
                <span className="badge">{a.audience === "stream" ? label.get(a.streamId ?? "") : AUD[a.audience]}</span>
                {a.channels.filter((c) => c !== "app").map((c) => <span key={c} className="badge">{c.toUpperCase()}</span>)}
              </div>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm">{a.body}</p>
            <p className="mt-2 text-xs text-stone-500">{by ?? t("School")} · {a.createdAt.toLocaleString("en-GB", { timeZone: "Africa/Kampala" })}</p>
          </article>
        ))}
        {!items.length && <div className="card muted">{t("No announcements yet.")}</div>}
      </div>
      {outbox.length > 0 && (
        <div className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">{t("Delivery report")}</h2>
          <table className="table">
            <thead><tr><th>{t("When")}</th><th>{t("Type")}</th><th>{t("To")}</th><th>{t("Status")}</th><th>{t("Credits")}</th></tr></thead>
            <tbody>{outbox.map((m) => (
              <tr key={m.id}><td className="text-xs">{m.createdAt.toLocaleString("en-GB", { timeZone: "Africa/Kampala" })}</td><td>{t(valueLabel(m.channel))} · {t(valueLabel(m.kind))}</td><td>{m.to}</td>
                <td><span className="badge">{t(valueLabel(m.status))}</span>{m.error && <span className="ml-1 text-xs text-red-600">{m.error}</span>}</td><td>{m.credits}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
