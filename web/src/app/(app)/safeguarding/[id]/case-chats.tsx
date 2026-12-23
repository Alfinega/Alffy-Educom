"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { decideChatAccess, endChatAccess, requestChatAccess } from "@/app/(app)/chat/e2e";
import { useT } from "@/lib/i18n-client";

type Req = { id: string; conversationId: string; requestedBy: string; requester: string; reason: string; minutes: number; status: string; endsAt: string | null; decider: string | null; live: boolean };

/** Ask to open a chat for this case; a second lead approves; the asker opens it until the time runs out. */
export function CaseChats({ caseId, me, chats, requests, open }: { caseId: string; me: string; chats: { id: string; name: string }[]; requests: Req[]; open: boolean }) {
  const t = useT();
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const name = (id: string) => chats.find((c) => c.id === id)?.name ?? "Chat";
  async function act(p: Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true); setMsg("");
    const r = await p; setBusy(false);
    setMsg(r.ok ? done : (r as { error: string }).error);
    if (r.ok) router.refresh();
  }
  async function ask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await act(requestChatAccess({ caseId, conversationId: String(f.get("conversationId")), reason: String(f.get("reason")), minutes: Number(f.get("minutes")) }), "Asked. Another safeguarding lead has to approve it.");
  }
  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">{t("Chats")}</h2>
      <p className="muted text-sm">{t("Chats are encrypted. To open one, give a reason; a second lead approves, access lasts the time you set, and every message opened is logged.")}</p>
      {requests.length > 0 && (
        <ul className="divide-y text-sm">{requests.map((r) => {
          const live = r.live;
          return (
            <li key={r.id} className="space-y-1 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><span className="font-medium">{name(r.conversationId)}</span> · {r.minutes}{" "}{t("min · asked by")}{" "}{r.requester}</span>
                <span className="badge">{live ? "open" : r.status === "approved" ? "time up" : r.status}</span>
              </div>
              <p className="text-stone-600">{r.reason}</p>
              <div className="flex gap-2">
                {r.status === "pending" && r.requestedBy !== me && <>
                  <button className="btn btn-sm" disabled={busy} onClick={() => act(decideChatAccess({ id: r.id, approve: true }), "Approved.")}>{t("Approve")}</button>
                  <button className="btn-secondary btn-sm" disabled={busy} onClick={() => act(decideChatAccess({ id: r.id, approve: false }), "Turned down.")}>{t("Turn down")}</button></>}
                {r.status === "pending" && r.requestedBy === me && <span className="muted text-xs">{t("Waiting for another lead to approve.")}</span>}
                {live && r.requestedBy === me && <Link className="btn btn-sm" href={`/chat/${r.conversationId}?access=${r.id}`}>{t("Open chat")}</Link>}
                {live && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => act(endChatAccess(r.id), "Access ended.")}>{t("End access")}</button>}
              </div>
            </li>
          );
        })}</ul>
      )}
      {open && chats.length > 0 && (
        <form onSubmit={ask} className="grid gap-2 sm:grid-cols-4">
          <select name="conversationId" className="input sm:col-span-2" required>{chats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select name="minutes" className="input" defaultValue="30">{[15, 30, 60, 120].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select>
          <button className="btn" disabled={busy}>{t("Ask to open")}</button>
          <textarea name="reason" className="input sm:col-span-4" placeholder={t("Why you need to read this chat (at least 20 characters)")} minLength={20} required />
        </form>
      )}
      {open && !chats.length && <p className="muted text-sm">{t("This case's student (or their parents) isn't in any chat")}{""}.</p>}
      {msg && <p className="text-sm">{msg}</p>}
    </section>
  );
}
