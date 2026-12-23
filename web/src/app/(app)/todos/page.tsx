import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { todayUG } from "@/lib/queries";
import { DAYS, defaultTimetable, periodTime } from "@/lib/timetable";
import { kampalaDay } from "@/lib/events";
import { eventsForTodos, myLessons, myTodos } from "@/lib/todos";
import { TodoForm } from "./form";
import { removeTodo, tickTodo } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("To-dos") };
}

const nice = (d: string) => new Date(`${d}T12:00:00+03:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Kampala" });

export default async function Todos() {
  const { t } = await getT();
  const ctx = await requirePage("announce.view");
  const cfg = ctx.school.settings.timetable ?? defaultTimetable;
  const [todos, lessons, events] = await Promise.all([myTodos(ctx), myLessons(ctx), eventsForTodos(ctx)]);
  const today = todayUG();
  const lessonLabel = new Map(lessons.map((l) => [l.id, `${DAYS[l.day - 1]} period ${l.period} · ${l.code} · ${l.where}`]));
  const eventLabel = new Map(events.map((e) => [e.id, `${e.title} · ${nice(kampalaDay(e.startsAt))}`]));
  const lessonOpts = lessons.map((l) => ({ value: l.id, label: lessonLabel.get(l.id)! }));
  const eventOpts = events.map((e) => ({ value: e.id, label: eventLabel.get(e.id)! }));
  const open = todos.filter((tv) => !tv.doneAt);
  const done = todos.filter((tv) => tv.doneAt).sort((a, b) => b.doneAt!.getTime() - a.doneAt!.getTime()).slice(0, 20);
  const groups: [string, typeof open][] = [
    ["Overdue", open.filter((tv) => tv.dueOn && tv.dueOn < today)],
    ["Today", open.filter((tv) => tv.dueOn === today)],
    ["Coming up", open.filter((tv) => tv.dueOn && tv.dueOn > today)],
    ["No date", open.filter((tv) => !tv.dueOn)],
  ];
  const onSlot = new Map<string, typeof open>();
  for (const tv of open) if (tv.slotId) onSlot.set(tv.slotId, [...(onSlot.get(tv.slotId) ?? []), tv]);
  const periods = Math.max(cfg.periodsPerDay, ...lessons.map((l) => l.period), 0);

  const Item = ({ tv }: { tv: (typeof todos)[number] }) => (
    <li className="py-2">
      <div className="flex items-start gap-2">
        <form action={tickTodo}><input type="hidden" name="id" value={tv.id} /><input type="hidden" name="done" value={tv.doneAt ? "0" : "1"} />
          <button aria-label={tv.doneAt ? fill(t("Mark \"%s\" not done"), tv.title) : fill(t("Mark \"%s\" done"), tv.title)} className={`mt-0.5 h-5 w-5 rounded border ${tv.doneAt ? "border-brand-600 bg-brand-600 text-white" : "border-stone-400"}`}>{tv.doneAt ? "✓" : ""}</button></form>
        <div className="min-w-0 flex-1">
          <div className={tv.doneAt ? "text-stone-400 line-through" : "font-medium"}>{tv.title}</div>
          <div className="text-xs text-stone-500">
            {[tv.dueOn && `Due ${nice(tv.dueOn)}`, tv.slotId && lessonLabel.get(tv.slotId), tv.eventId && eventLabel.get(tv.eventId)].filter(Boolean).join(" · ")}
          </div>
          {tv.notes && <p className="whitespace-pre-wrap text-sm text-stone-600">{tv.notes}</p>}
          {!tv.doneAt && (
            <details className="mt-1 text-sm"><summary className="cursor-pointer text-stone-500">{t("Edit")}</summary>
              <div className="mt-2"><TodoForm compact lessons={lessonOpts} events={eventOpts} initial={{ id: tv.id, title: tv.title, notes: tv.notes, dueOn: tv.dueOn, slotId: tv.slotId, eventId: tv.eventId }} /></div>
              <form action={removeTodo} className="mt-2"><input type="hidden" name="id" value={tv.id} /><button className="text-red-700 underline">{t("Delete")}</button></form>
            </details>
          )}
        </div>
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("To-dos")}</h1><p className="muted">{t("Your own list. Put a to-do on a lesson to see it in your")}{" "}<Link className="underline" href="/timetable">timetable</Link>{t(", or give it a date or an event to see it in the")}{" "}<Link className="underline" href="/events">calendar</Link>{t(". Only you see your to-dos.")}</p></div>
      <TodoForm lessons={lessonOpts} events={eventOpts} />
      <div className="card">
        {groups.map(([name, list]) => list.length > 0 && (
          <section key={name} className="mb-3">
            <h2 className={`font-semibold ${name === "Overdue" ? "text-red-700" : ""}`}>{name} ({list.length})</h2>
            <ul className="divide-y divide-stone-200 dark:divide-stone-800">{list.map((tv) => <Item key={tv.id} tv={tv} />)}</ul>
          </section>
        ))}
        {open.length === 0 && <p className="muted">{t("Nothing to do. Add something above.")}</p>}
      </div>
      {lessons.length > 0 && (
        <div className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">{t("My week")}</h2>
          <table className="table min-w-[640px] table-fixed text-xs">
            <thead><tr><th className="w-16">{t("Period")}</th>{DAYS.map((d) => <th key={d}>{d}</th>)}</tr></thead>
            <tbody>{Array.from({ length: periods }, (_, i) => i + 1).map((p) => (
              <tr key={p}><td className="text-stone-500">{p}<br />{periodTime(p, cfg)}</td>
                {DAYS.map((_, di) => (
                  <td key={di} className="align-top">{lessons.filter((l) => l.day === di + 1 && l.period === p).map((l) => (
                    <div key={l.id} className="mb-1 rounded-md bg-brand-50 px-2 py-1 dark:bg-brand-950">
                      <div className="font-medium">{l.code}</div><div className="text-stone-500">{l.where}{l.room ? ` · ${l.room}` : ""}</div>
                      {(onSlot.get(l.id) ?? []).map((tv) => <div key={tv.id} className="mt-1 truncate text-amber-800" title={tv.title}>☐ {tv.title}</div>)}
                    </div>
                  ))}</td>
                ))}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {done.length > 0 && (
        <details className="card"><summary className="cursor-pointer font-semibold">{t("Done (")}{done.length})</summary>
          <ul className="divide-y divide-stone-200 dark:divide-stone-800">{done.map((tv) => <Item key={tv.id} tv={tv} />)}</ul>
          <p className="mt-2 text-xs text-stone-500">{t("Ticked-off to-dos are cleared after 30 days.")}</p>
        </details>
      )}
    </div>
  );
}
