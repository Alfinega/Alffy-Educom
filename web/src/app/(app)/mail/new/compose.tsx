"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveDraftAction, sendMailAction } from "../actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

/* The compose screen (C-EDU-089). People come from the list this person may write to; classes expand when sent. */

type Person = { userId: string; name: string; role: string };
type Init = { to: string[]; cc: string[]; subject: string; body: string; replyToId: string | null; draftId: string | null };

function Picker({ label, people, value, onChange }: { label: string; people: Person[]; value: string[]; onChange: (v: string[]) => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const chosen = people.filter((p) => value.includes(p.userId));
  const matches = q.trim() ? people.filter((p) => !value.includes(p.userId) && p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  return (
    <div className="space-y-1">
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-1">{chosen.map((p) => <button key={p.userId} type="button" className="badge" onClick={() => onChange(value.filter((x) => x !== p.userId))} aria-label={fill(t("Remove %s"), p.name)}>{p.name} ×</button>)}</div>
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Type a name")} aria-label={`${label}: add a person`} data-testid={`pick-${label.toLowerCase()}`} />
      {matches.length > 0 && <ul className="card space-y-0.5 p-1">{matches.map((p) => <li key={p.userId}><button type="button" className="w-full rounded px-2 py-1 text-left text-sm hover:bg-stone-100 dark:hover:bg-stone-800" onClick={() => { onChange([...value, p.userId]); setQ(""); }}>{p.name} <span className="muted">· {p.role}</span></button></li>)}</ul>}
    </div>
  );
}

export function Compose({ people, classes, init }: { people: Person[]; classes: { id: string; name: string }[]; init: Init }) {
  const t = useT();
  const router = useRouter();
  const [to, setTo] = useState(init.to.filter((x) => people.some((p) => p.userId === x)));
  const [cc, setCc] = useState(init.cc.filter((x) => people.some((p) => p.userId === x)));
  const [groups, setGroups] = useState<{ streamId: string; who: "students" | "parents" }[]>([]);
  const [subject, setSubject] = useState(init.subject);
  const [body, setBody] = useState(init.body);
  const [draftId, setDraftId] = useState(init.draftId);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [g, setG] = useState({ streamId: classes[0]?.id ?? "", who: "students" as "students" | "parents" });
  const dropped = useMemo(() => init.to.length + init.cc.length - to.length - cc.length, [init, to.length, cc.length]);
  const payload = () => ({ to, cc, classes: groups, subject, body, replyToId: init.replyToId, draftId });
  return (
    <div className="space-y-3">
      {dropped > 0 && <p className="text-sm text-amber-700">{t("Some people from the earlier message aren't on your list, so they were left off.")}</p>}
      <Picker label={t("To")} people={people} value={to} onChange={setTo} />
      {classes.length > 0 && <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">{t("Whole class")}<select className="input" value={g.streamId} onChange={(e) => setG({ ...g, streamId: e.target.value })}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="text-sm">{t("Who")}<select className="input" value={g.who} onChange={(e) => setG({ ...g, who: e.target.value === "parents" ? "parents" : "students" })}><option value="students">{t("Students")}</option><option value="parents">{t("Parents")}</option></select></label>
        <button type="button" className="btn-secondary" onClick={() => !groups.some((x) => x.streamId === g.streamId && x.who === g.who) && setGroups([...groups, g])}>{t("Add class")}</button>
        {groups.map((x, i) => <button key={i} type="button" className="badge" onClick={() => setGroups(groups.filter((_, j) => j !== i))}>{classes.find((c) => c.id === x.streamId)?.name} · {x.who} ×</button>)}
      </div>}
      <Picker label={t("Cc")} people={people} value={cc} onChange={setCc} />
      <label className="block text-sm">{t("Subject")}<input className="input" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} data-testid="subject" /></label>
      <label className="block text-sm">{t("Message")}<textarea className="input min-h-[16rem]" value={body} onChange={(e) => setBody(e.target.value)} data-testid="body" /></label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={pending} data-testid="send" onClick={() => start(async () => { const r = await sendMailAction(payload()); setMsg(r.error ?? r.ok ?? null); if (r.id && !r.error) router.push(`/mail/${r.id}`); })}>{pending ? t("Working…") : t("Send")}</button>
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => start(async () => { const r = await saveDraftAction(payload()); if (r.id) setDraftId(r.id); setMsg(r.error ?? r.ok ?? null); })}>{t("Save draft")}</button>
        <span className="muted text-sm" role="status">{msg}</span>
      </div>
    </div>
  );
}
