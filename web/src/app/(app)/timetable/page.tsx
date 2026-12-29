import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { currentTerm, streamsOf, streamLabel, termsOf } from "@/lib/queries";
import { DAYS, defaultTimetable, periodTime } from "@/lib/timetable";
import { openTodosOnSlots } from "@/lib/todos";
import { AutoFill, DeleteSlot, SlotForm } from "./forms";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Timetable") };
}

export default async function Timetable({ searchParams }: PageProps<"/timetable">) {
  const { t } = await getT();
  const ctx = await requirePage("timetable.view", "timetable.manage");
  const sp = await searchParams;
  const cfg = ctx.school.settings.timetable ?? defaultTimetable;
  const [terms, streams, cur, subjects] = await Promise.all([
    termsOf(ctx.school.id), streamsOf(ctx.school.id), currentTerm(ctx.school.id),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)),
  ]);
  const myIds = ctx.memberships.filter((m) => m.role === "staff" || m.role === "hod").map((m) => m.id);
  const mine = sp.view === "mine" || (!ctx.perms.has("timetable.manage") && sp.view !== "class");
  const termId = typeof sp.term === "string" ? sp.term : cur?.id ?? "";
  const term = terms.find((tv) => tv.id === termId);
  const streamId = typeof sp.stream === "string" ? sp.stream : streams.find((x) => x.level === "S4")?.id ?? "";
  const stream = streams.find((x) => x.id === streamId);
  const staff = await db.select({ id: s.memberships.id, name: s.users.name, dept: s.memberships.department }).from(s.memberships)
    .innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.memberships.schoolId, ctx.school.id), inArray(s.memberships.role, ["staff", "hod", "institution_admin"])));
  const slots = term ? await db.select().from(s.timetableSlots).where(and(
    eq(s.timetableSlots.termId, term.id),
    mine ? inArray(s.timetableSlots.teacherId, myIds.concat("00000000-0000-0000-0000-000000000000")) : eq(s.timetableSlots.streamId, streamId || "00000000-0000-0000-0000-000000000000"),
  )) : [];
  const todos = await openTodosOnSlots(ctx, slots.map((x) => x.id));
  const subj = new Map(subjects.map((x) => [x.id, x]));
  const who = new Map(staff.map((x) => [x.id, x.name]));
  const where = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const canManage = ctx.perms.has("timetable.manage") && !mine && !!stream && !!term?.isActive;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h1">{t("Timetable")}</h1>
          <p className="muted">{cfg.periodsPerDay}{" "}{t("periods of")}{" "}{cfg.periodMinutes}{" "}{t("minutes from")}{" "}{cfg.startTime}{t(". Clashes for a class, a teacher or a room are blocked.")}</p></div>
        {canManage && <AutoFill termId={term!.id} streamId={stream!.id} />}
      </div>
      <form className="card flex flex-wrap items-end gap-3">
        <div><label className="label">{t("Term")}</label>
          <select name="term" defaultValue={termId} className="input w-auto">{terms.map((tv) => <option key={tv.id} value={tv.id}>{tv.name} {tv.year}</option>)}</select></div>
        <div><label className="label">{t("View")}</label>
          <select name="view" defaultValue={mine ? "mine" : "class"} className="input w-auto">
            {myIds.length > 0 && <option value="mine">{t("My lessons")}</option>}<option value="class">{t("A class")}</option>
          </select></div>
        <div><label className="label">{t("Class")}</label>
          <select name="stream" defaultValue={streamId} className="input w-auto">{streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
        <button className="btn-secondary">{t("Show")}</button>
      </form>
      {canManage && (
        <SlotForm termId={term!.id} streamId={stream!.id} periods={cfg.periodsPerDay}
          subjects={subjects.filter((x) => x.stages.length === 0 || x.stages.includes(stream!.stage)).map((x) => ({ id: x.id, label: `${x.name} (${x.code})` }))}
          teachers={staff.map((x) => ({ id: x.id, label: `${x.name}${x.dept ? ` · ${x.dept}` : ""}` }))} />
      )}
      <div className="card overflow-x-auto">
        <h2 className="mb-3 font-semibold">{mine ? t("My lessons") : stream ? streamLabel(stream) : t("Choose a class")}{term ? ` · ${term.name} ${term.year}` : ""}</h2>
        <table className="table min-w-[720px] table-fixed">
          <thead><tr><th className="w-20">{t("Period")}</th>{DAYS.map((d) => <th key={d}>{t(d)}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: cfg.periodsPerDay }, (_, i) => i + 1).map((p) => (
              <tr key={p}>
                <td className="text-xs text-stone-500">{p}<br />{periodTime(p, cfg)}</td>
                {DAYS.map((_, di) => {
                  const here = slots.filter((x) => x.day === di + 1 && x.period === p);
                  return (
                    <td key={di} className="align-top">
                      {here.map((x) => (
                        <div key={x.id} className="mb-1 rounded-md bg-brand-50 px-2 py-1 text-xs">
                          <div className="font-medium">{subj.get(x.subjectId)?.code}</div>
                          <div className="text-stone-500">{mine ? where.get(x.streamId) : who.get(x.teacherId ?? "") ?? t("No teacher")}{x.room ? ` · ${x.room}` : ""}</div>
                          {todos.filter((tv) => tv.slotId === x.id).map((tv) => <a key={tv.id} href="/todos" className="mt-1 block truncate text-amber-800" title={fill(t("Your to-do: %s"), tv.title)}>☐ {tv.title}</a>)}
                          {mine && term?.isActive && <Link href={`/topics/${x.streamId}/${x.subjectId}`} className="mt-1 block text-brand-700 underline">{t("Record topic")}</Link>}
                          {canManage && <DeleteSlot id={x.id} />}
                        </div>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {slots.length === 0 && <p className="muted mt-3">{t("No lessons yet.")}</p>}
      </div>
    </div>
  );
}
