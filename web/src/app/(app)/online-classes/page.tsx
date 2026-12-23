import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { OFFERED_STAGES, subjectOffered } from "@/lib/onboarding-plan";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { teachScope } from "@/lib/learning";
import { attendedEnough, audienceLabels, DATA_MODES, heldMinutes, familyStreams, forStreams, isSchoolLeader, kampalaTime } from "@/lib/online-classes";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { cancelClass, scheduleClass } from "./actions";
import { AudiencePicker } from "./audience-picker";
import { getLoc, getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Online classes") };
}

type Row = typeof s.onlineClasses.$inferSelect;
type Labels = Awaited<ReturnType<typeof audienceLabels>>;

const STATUS: Record<Row["status"], { label: string; cls: string }> = {
  live: { label: "Live now", cls: "bg-red-100 text-red-800" },
  scheduled: { label: "Coming up", cls: "bg-brand-50 text-brand-700" },
  ended: { label: "Ended", cls: "" },
  cancelled: { label: "Cancelled", cls: "bg-stone-100 text-stone-500 line-through" },
};

const order = (r: Row) => (r.status === "live" ? 0 : r.status === "scheduled" ? 1 : 2);
const sortRows = (rows: Row[]) => rows.sort((a, b) => order(a) - order(b) || (order(a) === 1 ? a.startsAt.getTime() - b.startsAt.getTime() : b.startsAt.getTime() - a.startsAt.getTime()));

async function List({ rows, labels, hosts, teacher, extra }: { rows: Row[]; labels: Labels; hosts: Map<string, string>; teacher: boolean; extra?: (r: Row) => React.ReactNode }) {
  const { t } = await getT();
  const loc = await getLoc();
  return (
    <div className="card overflow-x-auto p-0">
      <table className="table">
        <thead><tr><th>{t("When (Kampala)")}</th><th>{t("Lesson")}</th><th>{t("For")}</th><th>{t("Teacher")}</th><th>{t("Status")}</th>{extra && <th>{t("Attendance")}</th>}<th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="text-xs">{kampalaTime(r.startsAt, loc)}<br /><span className="text-stone-500">{fill(t("%s min"), r.minutes)}</span></td>
              <td><Link className="text-brand-700 underline" href={`/online-classes/${r.id}`}>{r.title}</Link><br /><span className="text-xs text-stone-500">{labels.subject(r.subjectId)}</span></td>
              <td className="text-xs">{labels.audience(r)}</td>
              <td className="text-xs">{hosts.get(r.hostId) ?? t("Teacher")}</td>
              <td><span className={`badge ${STATUS[r.status].cls}`}>{t(STATUS[r.status].label)}</span></td>
              {extra && <td className="text-xs">{extra(r)}</td>}
              <td className="text-right">
                {r.status === "live" && <Link href={`/online-classes/${r.id}`} className="btn btn-sm">{t("Join")}</Link>}
                {teacher && r.status === "scheduled" && (
                  <ActionForm action={cancelClass} className="inline"><input type="hidden" name="id" value={r.id} /><Submit className="btn-secondary btn-sm">{t("Cancel")}</Submit></ActionForm>
                )}
              </td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={extra ? 7 : 6} className="muted text-center">{t("No online classes yet.")}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

async function hostNames(rows: Row[]) {
  const ids = [...new Set(rows.map((r) => r.hostId))];
  const users = ids.length ? await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, ids)) : [];
  return new Map(users.map((u) => [u.id, u.name]));
}

/** The next full hour, Kampala time, as a datetime-local value. */
function nextHourKampala() {
  return new Date(new Date().getTime() + 4 * 3600_000).toISOString().slice(0, 14) + "00";
}

const recentOrLater = () => gte(s.onlineClasses.startsAt, new Date(new Date().getTime() - 30 * 86_400_000));

export default async function OnlineClasses() {
  const { t } = await getT();
  const ctx = await requirePage("learning.teach", "learning.study", "portal");
  requireModule(ctx, "online_classes");
  const intro = (
    <div>
      <h1 className="h1">{t("Online classes")}</h1>
      <p className="muted">{t("Live lessons with the teacher's video, sound, screen and whiteboard, plus chat and hands up. The schedule is saved on this device; joining a live lesson needs internet.")}</p>
    </div>
  );
  const dataNote = (
    <p className="text-xs text-stone-500">{t("Data use while in a lesson:")}{" "}{Object.values(DATA_MODES).map((m) => `${t(m.label).toLowerCase()} ${t(m.perHour)}`).join(", ")}{t(". You can switch inside the lesson.")}</p>
  );

  if (ctx.perms.has("learning.teach")) {
    const leader = isSchoolLeader(ctx);
    const scope = await teachScope(ctx); // null = admin (everything)
    const [allStreams, allSubjects] = await Promise.all([
      db.select({ id: s.streams.id, name: s.streams.name, levelId: s.levels.id, level: s.levels.name, sort: s.levels.sortOrder }).from(s.streams)
        .innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(and(eq(s.streams.schoolId, ctx.school.id), inArray(s.levels.stage, [...OFFERED_STAGES]))),
      db.select({ id: s.subjects.id, name: s.subjects.name, department: s.subjects.department, stages: s.subjects.stages }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).then((r) => r.filter((x) => subjectOffered(x.stages))),
    ]);
    // Teachers see the subjects and streams they teach; HODs their department's subjects everywhere; admins everything.
    const subjects = allSubjects.filter((sb) => !scope || scope.departments.includes(sb.department) || scope.pairs.some((p) => p.subjectId === sb.id)).sort((a, b) => a.name.localeCompare(b.name));
    const streams = allStreams.filter((st) => !scope || scope.departments.length > 0 || scope.pairs.some((p) => p.streamId === st.id))
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
    // A teacher may teach only some streams of a class: then the class row reads "S4 A" or "S4 (my streams)", not "S4 (all)".
    const levels = [...new Map(streams.map((st) => {
      const mine = streams.filter((x) => x.levelId === st.levelId);
      const all = allStreams.filter((x) => x.levelId === st.levelId).length;
      const label = mine.length === all ? (all > 1 ? `${st.level} (all)` : st.level) : mine.length === 1 ? `${st.level} ${mine[0].name}` : `${st.level} (my streams)`;
      return [st.levelId, { id: st.levelId, name: st.level, label, streams: mine.map((x) => ({ id: x.id, name: x.name })) }];
    })).values()];
    const myStreams = streams.map((x) => x.id);

    const rows = sortRows(await db.select().from(s.onlineClasses)
      .where(and(eq(s.onlineClasses.schoolId, ctx.school.id), recentOrLater(), scope ? or(eq(s.onlineClasses.hostId, ctx.user.id), forStreams(myStreams), eq(s.onlineClasses.audience, "staff")) : undefined))
      .orderBy(desc(s.onlineClasses.startsAt)).limit(200));
    const [labels, hosts] = await Promise.all([audienceLabels(ctx.school.id, rows.map((r) => r.id), t), hostNames(rows)]);
    return (
      <div className="space-y-6">
        {intro}
        {subjects.length || leader ? (
          <ActionForm action={scheduleClass} resetOnSuccess className="card space-y-3">
            <h2 className="font-semibold">{leader ? t("Schedule an online class or staff meeting") : t("Schedule an online class")}</h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2"><label className="label" htmlFor="subjectId">{t("Subject")}</label>
                <select id="subjectId" name="subjectId" className="input" required={!leader} defaultValue="">
                  <option value="" disabled={!leader}>{leader ? t("No subject (assembly, meeting, revision)") : t("Choose a subject")}</option>
                  {subjects.map((sb) => <option key={sb.id} value={sb.id}>{sb.name}</option>)}
                </select><FormFieldError name="subjectId" /></div>
              <div><label className="label" htmlFor="startsAt">{t("Starts (Kampala time)")}</label><input id="startsAt" name="startsAt" type="datetime-local" defaultValue={nextHourKampala()} className="input" required /><FormFieldError name="startsAt" /></div>
              <div><label className="label" htmlFor="minutes">{t("Length (minutes)")}</label><input id="minutes" name="minutes" type="number" min={10} max={240} defaultValue={40} className="input" /><FormFieldError name="minutes" /></div>
              <div className="sm:col-span-4"><AudiencePicker levels={levels} canSchool={leader} /></div>
              <div className="sm:col-span-4"><label className="label" htmlFor="title">{t("Title")}</label><input id="title" name="title" className="input" placeholder={t("e.g. Fractions: adding unlike denominators")} required /><FormFieldError name="title" /></div>
              <div className="sm:col-span-4"><label className="label" htmlFor="agenda">{t("What to prepare (optional)")}</label><textarea id="agenda" name="agenda" className="input min-h-20" placeholder={t("Pages to read, what to bring")} /></div>
              <label className="flex items-start gap-2 text-sm sm:col-span-4"><input type="checkbox" name="waitingRoom" className="mt-1" /> <span>{t("Waiting room: people wait until you let them in. You can also switch this on or off inside the room.")}</span></label>
            </div>
            <div className="flex flex-wrap gap-2"><Submit>{t("Schedule")}</Submit><Submit className="btn-secondary" name="now" value="1">{t("Start now")}</Submit></div>
            <p className="text-xs text-stone-500">{t("Students and parents are told straight away, and again when you open the lesson. You can open it from 15 minutes before the start time, or press Start now to teach straight away (the time above is then ignored).")}{!leader && t(" You can choose the streams where you teach the subject.")}</p>
          </ActionForm>
        ) : <p className="card muted">{t("You have no classes assigned to teach.")}</p>}
        <List rows={rows} labels={labels} hosts={hosts} teacher />
        {dataNote}
      </div>
    );
  }

  // Students see their class's lessons; parents see each child's, with how long the child was in each.
  const fam = await familyStreams(ctx);
  if (!fam.streamIds.length) return <div className="space-y-6">{intro}<p className="card muted">{t("There's no class linked to your account this year.")}</p></div>;
  const rows = sortRows(await db.select().from(s.onlineClasses)
    .where(and(eq(s.onlineClasses.schoolId, ctx.school.id), forStreams(fam.streamIds), recentOrLater()))
    .orderBy(desc(s.onlineClasses.startsAt)).limit(200));
  const [labels, hosts, links] = await Promise.all([
    audienceLabels(ctx.school.id, rows.map((r) => r.id), t), hostNames(rows),
    rows.length ? db.select().from(s.onlineClassStreams).where(inArray(s.onlineClassStreams.classId, rows.map((r) => r.id))) : Promise.resolve([]),
  ]);
  const studentIds = fam.rows.map((r) => r.studentId);
  const visits = rows.length && studentIds.length ? await db.select({ classId: s.onlineClassParticipants.classId, studentId: s.onlineClassParticipants.studentId, secondsIn: s.onlineClassParticipants.secondsIn })
    .from(s.onlineClassParticipants).where(and(inArray(s.onlineClassParticipants.classId, rows.map((r) => r.id)), inArray(s.onlineClassParticipants.studentId, studentIds))) : [];
  const kidName = (id: string) => fam.kids.find((k) => k.id === id)?.name ?? "";
  const extra = (r: Row) => {
    if (r.status !== "ended") return "—";
    const who = fam.rows.filter((f) => r.audience === "school" || links.some((l) => l.classId === r.id && l.streamId === f.streamId));
    return who.map((f) => {
      const secs = visits.filter((v) => v.classId === r.id && v.studentId === f.studentId).reduce((t, v) => t + v.secondsIn, 0);
      const label = secs ? fill(t(attendedEnough(secs, r) ? "%s of %s min, attended" : "%s of %s min, too short to count"), Math.max(1, Math.round(secs / 60)), Math.round(heldMinutes(r))) : t("Didn't join");
      return <div key={f.studentId}>{fam.rows.length > 1 || !f.own ? `${f.own ? t("You") : kidName(f.studentId)}: ` : ""}{label}</div>;
    });
  };
  return (
    <div className="space-y-6">
      {intro}
      {fam.kids.length > 0 && !fam.me && <p className="card text-sm">{t("If your child uses your phone or computer for school, you can join a live lesson for them: open it when it shows")}{" "}<b>{t("Live now")}</b>{t(". Their time in the lesson counts towards their attendance.")}</p>}
      <List rows={rows} labels={labels} hosts={hosts} teacher={false} extra={extra} />
      {dataNote}
    </div>
  );
}
