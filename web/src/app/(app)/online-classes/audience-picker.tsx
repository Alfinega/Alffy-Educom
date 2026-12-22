"use client";
import { useState } from "react";

type Level = { id: string; name: string; label: string; streams: { id: string; name: string }[] };

/**
 * Who a lesson is for: the whole school, or any mix of classes (every stream in them) and single streams.
 * Plain checkboxes; a ticked class sends each of its streams, so a teacher who has only some streams of a class gets just those.
 */
export function AudiencePicker({ levels, canSchool }: { levels: Level[]; canSchool: boolean }) {
  const [audience, setAudience] = useState<"streams" | "school" | "staff">("streams");
  const [levelsOn, setLevelsOn] = useState<Set<string>>(new Set());
  const [streamsOn, setStreamsOn] = useState<Set<string>>(new Set());
  const flip = (set: Set<string>, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n; };
  const count = levels.reduce((t, l) => t + (levelsOn.has(l.id) ? l.streams.length : l.streams.filter((x) => streamsOn.has(x.id)).length), 0);

  return (
    <fieldset className="space-y-2">
      <legend className="label">Who is it for?</legend>
      {canSchool && (
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="audience" value="streams" checked={audience === "streams"} onChange={() => setAudience("streams")} /> Choose classes and streams</label>
          <label className="flex items-center gap-2"><input type="radio" name="audience" value="school" checked={audience === "school"} onChange={() => setAudience("school")} /> The whole school (students, parents and staff)</label>
          <label className="flex items-center gap-2"><input type="radio" name="audience" value="staff" checked={audience === "staff"} onChange={() => setAudience("staff")} /> A staff meeting (staff only)</label>
        </div>
      )}
      {!canSchool && <input type="hidden" name="audience" value="streams" />}
      {audience === "streams" && (
        <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-stone-200 p-2" data-testid="audience-picker">
          {levels.map((l) => {
            const whole = levelsOn.has(l.id);
            return (
              <div key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-stone-100 py-1 last:border-0">
                <label className="flex min-w-28 items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={whole} onChange={() => setLevelsOn((x) => flip(x, l.id))} />
                  {l.label}
                </label>
                {l.streams.length > 1 && l.streams.map((st) => (
                  <label key={st.id} className={`flex items-center gap-1.5 text-sm ${whole ? "text-stone-400" : ""}`}>
                    <input type="checkbox" name={whole ? undefined : "streams"} value={st.id} disabled={whole} checked={whole || streamsOn.has(st.id)} onChange={() => setStreamsOn((x) => flip(x, st.id))} />
                    {l.name} {st.name}
                  </label>
                ))}
                {whole && l.streams.map((st) => <input key={st.id} type="hidden" name="streams" value={st.id} />)}
              </div>
            );
          })}
          {!levels.length && <p className="muted text-sm">You have no classes assigned to teach.</p>}
        </div>
      )}
      {audience === "streams" && <p className="text-xs text-stone-500">{count ? `${count} stream${count === 1 ? "" : "s"} chosen.` : "Tick a class to include all its streams, or tick single streams."}</p>}
    </fieldset>
  );
}
