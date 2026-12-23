import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, gte, inArray, lte, ne, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, campusesOf, streamLabel, streamsOf } from "@/lib/queries";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { addDays, eventVisible, fromKampala, kampalaDay, kampalaTime, monthGrid, monthParam, occurrences, rsvpCounts, shiftMonth } from "@/lib/events";
import { eventScope } from "@/lib/school-events";
import { openTodosForCalendar } from "@/lib/todos";
import { EventForm } from "./forms";
import { cancelEvent, rsvpEvent } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Events calendar") };
}

const AUD: Record<string, string> = { all: "Whole school", staff: "Staff", parents: "Parents", students: "Students", stream: "One class" };
const ANSWER: Record<string, string> = { yes: "Coming", maybe: "Maybe", no: "Not coming" };

export default async function Events({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("announce.view", "announce.send");
  const manage = ctx.perms.has("announce.send");
  const month = monthParam((await searchParams).m);
  const today = kampalaDay(new Date());
  const weeks = monthGrid(month);
  const from = weeks[0][0] < today ? weeks[0][0] : today;
  const gridEnd = weeks.at(-1)![6];
  const listEnd = addDays(today, 60);
  const to = gridEnd > listEnd ? gridEnd : listEnd;

  const [scope, rows, campuses, streams, year] = await Promise.all([
    eventScope(ctx),
    db.select({ e: s.schoolEvents, by: s.users.name }).from(s.schoolEvents).leftJoin(s.users, eq(s.users.id, s.schoolEvents.createdBy))
      .where(and(eq(s.schoolEvents.schoolId, ctx.school.id), lte(s.schoolEvents.startsAt, fromKampala(addDays(to, 1))),
        or(ne(s.schoolEvents.repeat, "none"), gte(s.schoolEvents.startsAt, fromKampala(from))))).limit(1000),
    campusesOf(ctx.school.id),
    manage ? streamsOf(ctx.school.id) : Promise.resolve([]),
    activeYear(ctx.school.id),
  ]);
  const events = rows.filter((r) => eventVisible(r.e, scope));
  const ids = events.map((r) => r.e.id);
  const [rsvps, terms, todos] = await Promise.all([
    ids.length ? db.select().from(s.eventRsvps).where(inArray(s.eventRsvps.eventId, ids)) : Promise.resolve([]),
    year ? db.select().from(s.terms).where(eq(s.terms.yearId, year.id)) : Promise.resolve([]),
    openTodosForCalendar(ctx),
  ]);
  const todosOn = new Map<string, typeof todos>();
  for (const tv of todos) if (tv.dueOn) todosOn.set(tv.dueOn, [...(todosOn.get(tv.dueOn) ?? []), tv]);
  const todosFor = new Map<string, typeof todos>();
  for (const tv of todos) if (tv.eventId) todosFor.set(tv.eventId, [...(todosFor.get(tv.eventId) ?? []), tv]);
  const mine = new Map(rsvps.filter((r) => r.userId === ctx.user.id).map((r) => [r.eventId, r.response]));
  const campusName = new Map(campuses.map((c) => [c.id, c.name]));
  const multi = campuses.length > 1;
  const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
  const streamName = new Map(streams.map((x) => [x.id, streamLabel(x)]));

  // Each day's events, for the grid and the list.
  const byDay = new Map<string, typeof events>();
  for (const r of events) for (const d of occurrences(r.e, from, to)) byDay.set(d, [...(byDay.get(d) ?? []), r]);
  for (const list of byDay.values()) list.sort((a, b) => kampalaTime(a.e.startsAt).localeCompare(kampalaTime(b.e.startsAt)));
  const termMarks = new Map<string, string[]>();
  for (const tv of terms) {
    termMarks.set(tv.startsOn, [...(termMarks.get(tv.startsOn) ?? []), `${tv.name} starts`]);
    termMarks.set(tv.endsOn, [...(termMarks.get(tv.endsOn) ?? []), `${tv.name} ends`]);
  }
  const upcoming = [...byDay.entries()].filter(([d]) => d >= today && d <= listEnd).sort(([a], [b]) => a.localeCompare(b));
  const cancelled = manage ? events.filter((r) => r.e.cancelledAt && kampalaDay(r.e.cancelledAt) >= addDays(today, -30)) : [];
  const monthName = new Date(`${month}-15T12:00:00+03:00`).toLocaleDateString(loc, { month: "long", year: "numeric", timeZone: "Africa/Kampala" });

  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Events calendar")}</h1><p className="muted">{t("School events, term dates and who is coming. Your own")}{" "}<Link className="underline" href="/todos">{t("to-dos")}</Link>{" "}{t("with a date show here too.")}</p></div>
      {manage && (
        <EventForm today={today}
          streams={streams.filter((x) => inCampus(x.campusId, limit)).map((x) => ({ value: x.id, label: streamLabel(x) }))}
          campuses={multi ? campuses.filter((c) => inCampus(c.id, limit)).map((c) => ({ value: c.id, label: c.name })) : []}
          campusRequired={!!limit && limit.length > 1} />
      )}

      <div className="card overflow-x-auto">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Link className="btn-secondary" href={`/events?m=${shiftMonth(month, -1)}`}>{t("Previous")}</Link>
          <h2 className="font-semibold">{monthName}</h2>
          <Link className="btn-secondary" href={`/events?m=${shiftMonth(month, 1)}`}>{t("Next")}</Link>
        </div>
        <table className="w-full min-w-[640px] table-fixed border-collapse text-xs">
          <thead><tr>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <th key={d} className="p-1 text-left font-medium text-stone-500">{t(d)}</th>)}</tr></thead>
          <tbody>{weeks.map((w) => (
            <tr key={w[0]}>{w.map((d) => (
              <td key={d} className={`h-24 border border-stone-200 p-1 align-top ${d.slice(0, 7) !== month ? "bg-stone-50 text-stone-400" : ""} ${d === today ? "ring-2 ring-inset ring-brand-500" : ""}`}>
                <div className="font-semibold">{Number(d.slice(8))}</div>
                {(termMarks.get(d) ?? []).map((tv) => <div key={tv} className="truncate text-[11px] text-amber-700">{tv}</div>)}
                {(byDay.get(d) ?? []).slice(0, 3).map((r) => (
                  <div key={r.e.id} className={`truncate rounded px-1 ${r.e.cancelledAt ? "line-through text-stone-400" : "bg-brand-50 text-brand-800"}`} title={r.e.title}>
                    {r.e.allDay ? "" : `${kampalaTime(r.e.startsAt)} `}{r.e.title}
                  </div>
                ))}
                {(byDay.get(d)?.length ?? 0) > 3 && <div className="text-stone-500">+{byDay.get(d)!.length - 3} more</div>}
                {(todosOn.get(d) ?? []).slice(0, 2).map((tv) => <Link key={tv.id} href="/todos" className="block truncate text-amber-800" title={fill(t("Your to-do: %s"), tv.title)}>☐ {tv.title}</Link>)}
                {(todosOn.get(d)?.length ?? 0) > 2 && <Link href="/todos" className="block text-amber-800">{fill(t("+%s to-dos"), todosOn.get(d)!.length - 2)}</Link>}
              </td>
            ))}</tr>
          ))}</tbody>
        </table>
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold">{t("Next 60 days")}</h2>
        {upcoming.flatMap(([d, list]) => list.filter((r) => !r.e.cancelledAt).map((r) => {
          const counts = rsvpCounts(rsvps.filter((x) => x.eventId === r.e.id));
          const answer = mine.get(r.e.id);
          return (
            <article key={`${d}-${r.e.id}`} className="card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{r.e.title}</h3>
                  <p className="text-sm text-stone-600">
                    {new Date(`${d}T12:00:00+03:00`).toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Kampala" })}
                    {r.e.allDay ? t(" · all day") : ` · ${kampalaTime(r.e.startsAt)}${r.e.endsAt ? ` to ${kampalaTime(r.e.endsAt)}` : ""}`}
                    {r.e.location && ` · ${r.e.location}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <span className="badge">{r.e.audience === "stream" ? streamName.get(r.e.streamId ?? "") ?? t("One class") : AUD[r.e.audience]}</span>
                  {multi && <span className="badge">{r.e.campusId ? campusName.get(r.e.campusId) : t("Every campus")}</span>}
                  {r.e.repeat !== "none" && <span className="badge">{r.e.repeat === "weekly" ? t("Every week") : t("Every month")}</span>}
                </div>
              </div>
              {r.e.details && <p className="mt-2 whitespace-pre-wrap text-sm">{r.e.details}</p>}
              {(todosFor.get(r.e.id) ?? []).length > 0 && (
                <ul className="mt-2 text-sm text-amber-800">{todosFor.get(r.e.id)!.map((tv) => <li key={tv.id}><Link href="/todos">☐ {tv.title}</Link></li>)}</ul>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                {r.e.askRsvp && (
                  <form action={rsvpEvent} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={r.e.id} />
                    <span className="text-stone-500">{answer ? fill(t("Your answer: %s."), t(ANSWER[answer])) : t("Will you come?")}</span>
                    {(["yes", "maybe", "no"] as const).map((v) => (
                      <button key={v} name="response" value={v} className={answer === v ? "btn" : "btn-secondary"}>{t(ANSWER[v])}</button>
                    ))}
                  </form>
                )}
                {manage && r.e.askRsvp && <span className="text-xs text-stone-500">{counts.yes}{" "}{t("coming,")}{" "}{counts.maybe}{" "}{t("maybe,")}{" "}{counts.no}{" "}{t("not coming")}</span>}
                {manage && inCampus(r.e.campusId, limit) && (
                  <details className="ml-auto text-xs">
                    <summary className="cursor-pointer text-stone-500">{t("Cancel event")}</summary>
                    <form action={cancelEvent} className="mt-2 flex items-center gap-2">
                      <input type="hidden" name="id" value={r.e.id} />
                      <span>{r.e.repeat !== "none" ? t("This cancels every date of this event.") : t("Everyone it is for will be told.")}</span>
                      <button className="btn-secondary">{t("Cancel it")}</button>
                    </form>
                  </details>
                )}
              </div>
              {manage && <p className="mt-2 text-xs text-stone-500">{t("Added by")}{" "}{r.by ?? t("School")}</p>}
            </article>
          );
        }))}
        {!upcoming.some(([, l]) => l.some((r) => !r.e.cancelledAt)) && <div className="card muted">{t("No events in the next 60 days.")}</div>}
      </div>

      {cancelled.length > 0 && (
        <div className="card text-sm">
          <h2 className="mb-2 font-semibold">{t("Cancelled in the last 30 days")}</h2>
          <ul className="list-disc pl-5">{cancelled.map((r) => <li key={r.e.id}>{r.e.title} ({kampalaDay(r.e.startsAt)})</li>)}</ul>
        </div>
      )}
    </div>
  );
}
