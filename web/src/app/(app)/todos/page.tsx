import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { todayUG } from "@/lib/queries";
import { DAYS, defaultTimetable, periodTime } from "@/lib/timetable";
import { kampalaDay } from "@/lib/events";
import { eventsForTodos, myLessons, myTodos } from "@/lib/todos";
import { TodoForm } from "./form";
import { removeTodo, tickTodo } from "./actions";

export const metadata: Metadata = { title: "To-dos" };

const nice = (d: string) => new Date(`${d}T12:00:00+03:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Kampala" });

export default async function Todos() {
  const ctx = await requirePage("announce.view");
  const cfg = ctx.school.settings.timetable ?? defaultTimetable;
  const [todos, lessons, events] = await Promise.all([myTodos(ctx), myLessons(ctx), eventsForTodos(ctx)]);
  const today = todayUG();
  const lessonLabel = new Map(lessons.map((l) => [l.id, `${DAYS[l.day - 1]} period ${l.period} · ${l.code} · ${l.where}`]));
  const eventLabel = new Map(events.map((e) => [e.id, `${e.title} · ${nice(kampalaDay(e.startsAt))}`]));
  const lessonOpts = lessons.map((l) => ({ value: l.id, label: lessonLabel.get(l.id)! }));
  const eventOpts = events.map((e) => ({ value: e.id, label: eventLabel.get(e.id)! }));
  const open = todos.filter((t) => !t.doneAt);
  const done = todos.filter((t) => t.doneAt).sort((a, b) => b.doneAt!.getTime() - a.doneAt!.getTime()).slice(0, 20);
  const groups: [string, typeof open][] = [
    ["Overdue", open.filter((t) => t.dueOn && t.dueOn < today)],
    ["Today", open.filter((t) => t.dueOn === today)],
    ["Coming up", open.filter((t) => t.dueOn && t.dueOn > today)],
    ["No date", open.filter((t) => !t.dueOn)],
  ];
  const onSlot = new Map<string, typeof open>();
  for (const t of open) if (t.slotId) onSlot.set(t.slotId, [...(onSlot.get(t.slotId) ?? []), t]);
  const periods = Math.max(cfg.periodsPerDay, ...lessons.map((l) => l.period), 0);

  const Item = ({ t }: { t: (typeof todos)[number] }) => (
    <li className="py-2">
      <div className="flex items-start gap-2">
        <form action={tickTodo}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="done" value={t.doneAt ? "0" : "1"} />
          <button aria-label={t.doneAt ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`} className={`mt-0.5 h-5 w-5 rounded border ${t.doneAt ? "border-brand-600 bg-brand-600 text-white" : "border-stone-400"}`}>{t.doneAt ? "✓" : ""}</button></form>
        <div className="min-w-0 flex-1">
          <div className={t.doneAt ? "text-stone-400 line-through" : "font-medium"}>{t.title}</div>
          <div className="text-xs text-stone-500">
            {[t.dueOn && `Due ${nice(t.dueOn)}`, t.slotId && lessonLabel.get(t.slotId), t.eventId && eventLabel.get(t.eventId)].filter(Boolean).join(" · ")}
          </div>
          {t.notes && <p className="whitespace-pre-wrap text-sm text-stone-600">{t.notes}</p>}
          {!t.doneAt && (
            <details className="mt-1 text-sm"><summary className="cursor-pointer text-stone-500">Edit</summary>
              <div className="mt-2"><TodoForm compact lessons={lessonOpts} events={eventOpts} initial={{ id: t.id, title: t.title, notes: t.notes, dueOn: t.dueOn, slotId: t.slotId, eventId: t.eventId }} /></div>
              <form action={removeTodo} className="mt-2"><input type="hidden" name="id" value={t.id} /><button className="text-red-700 underline">Delete</button></form>
            </details>
          )}
        </div>
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <div><h1 className="h1">To-dos</h1><p className="muted">Your own list. Put a to-do on a lesson to see it in your <Link className="underline" href="/timetable">timetable</Link>, or give it a date or an event to see it in the <Link className="underline" href="/events">calendar</Link>. Only you see your to-dos.</p></div>
      <TodoForm lessons={lessonOpts} events={eventOpts} />
      <div className="card">
        {groups.map(([name, list]) => list.length > 0 && (
          <section key={name} className="mb-3">
            <h2 className={`font-semibold ${name === "Overdue" ? "text-red-700" : ""}`}>{name} ({list.length})</h2>
            <ul className="divide-y divide-stone-200 dark:divide-stone-800">{list.map((t) => <Item key={t.id} t={t} />)}</ul>
          </section>
        ))}
        {open.length === 0 && <p className="muted">Nothing to do. Add something above.</p>}
      </div>
      {lessons.length > 0 && (
        <div className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">My week</h2>
          <table className="table min-w-[640px] table-fixed text-xs">
            <thead><tr><th className="w-16">Period</th>{DAYS.map((d) => <th key={d}>{d}</th>)}</tr></thead>
            <tbody>{Array.from({ length: periods }, (_, i) => i + 1).map((p) => (
              <tr key={p}><td className="text-stone-500">{p}<br />{periodTime(p, cfg)}</td>
                {DAYS.map((_, di) => (
                  <td key={di} className="align-top">{lessons.filter((l) => l.day === di + 1 && l.period === p).map((l) => (
                    <div key={l.id} className="mb-1 rounded-md bg-brand-50 px-2 py-1 dark:bg-brand-950">
                      <div className="font-medium">{l.code}</div><div className="text-stone-500">{l.where}{l.room ? ` · ${l.room}` : ""}</div>
                      {(onSlot.get(l.id) ?? []).map((t) => <div key={t.id} className="mt-1 truncate text-amber-800" title={t.title}>☐ {t.title}</div>)}
                    </div>
                  ))}</td>
                ))}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {done.length > 0 && (
        <details className="card"><summary className="cursor-pointer font-semibold">Done ({done.length})</summary>
          <ul className="divide-y divide-stone-200 dark:divide-stone-800">{done.map((t) => <Item key={t.id} t={t} />)}</ul>
          <p className="mt-2 text-xs text-stone-500">Ticked-off to-dos are cleared after 30 days.</p>
        </details>
      )}
    </div>
  );
}
