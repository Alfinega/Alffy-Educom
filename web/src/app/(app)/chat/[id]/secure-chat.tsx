"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import * as c from "@/lib/e2e/crypto";
import { missingCopies } from "@/lib/e2e/rules";
import { screen } from "@/lib/content-filter";
import { PasscodeGate } from "@/components/chat-keys";
import { addKeyCopies, chatTyping, loadConversation, reportFlag, sendEncrypted, startKeyVersion } from "../e2e";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Data = Extract<Awaited<ReturnType<typeof loadConversation>>, { ok: true }>["data"];
type Shown = { id: string; senderId: string; createdAt: string; text: string; locked: boolean; legacy: boolean };
const when = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

/**
 * Shows and sends chat messages. Members unlock with their own passcode. A safeguarding lead with an approved request,
 * or EDUCOM staff in an approved support sign-in, unlock with their own passcode and their copy of the school or
 * platform key; the server logs every message it hands them.
 */
export function SecureChat({ conversationId, requestId, legacySend }: { conversationId: string; requestId: string | null; legacySend: React.ReactNode }) {
  const t = useT();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [identity, setIdentity] = useState<{ key: CryptoKey; publicKey: string; fingerprint: string } | null>(null);
  const [outsideKey, setOutsideKey] = useState<CryptoKey | null>(null); // school safeguarding private key, in memory only
  const [shown, setShown] = useState<Shown[]>([]);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [pass, setPass] = useState("");
  const keys = useRef(new Map<number, c.Bytes>());
  const lastTyping = useRef(0);
  // Tell the others "typing" at most every 3 seconds while keys are pressed.
  function onType(v: string) {
    setText(v);
    if (!data || !v.trim() || Date.now() - lastTyping.current < 3000) return;
    lastTyping.current = Date.now();
    void chatTyping(data.conversation.id);
  }

  const load = useCallback(async () => {
    const r = await loadConversation(conversationId, requestId);
    if (!r.ok) { setErr(r.error); return null; }
    setData(r.data); return r.data;
  }, [conversationId, requestId]);
  useEffect(() => { const t = setTimeout(() => void load(), 0); return () => clearTimeout(t); }, [load]);

  // Members refresh every 3 seconds while visible, so typing and read receipts show soon. Outside readers don't poll: each load is logged.
  useEffect(() => {
    if (!data || data.mode !== "member") return;
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 3000);
    return () => clearInterval(t);
  }, [data, load]);

  // Open the copies of the key this reader can reach, then the messages.
  useEffect(() => {
    if (!data) return;
    const unwrapper = data.mode === "member" ? identity?.key : outsideKey;
    (async () => {
      if (unwrapper) for (const w of data.myWraps) {
        if (keys.current.has(w.version)) continue;
        try { keys.current.set(w.version, await c.unwrapWith(w.wrap, unwrapper)); } catch { /* copy for an older key */ }
      }
      const out: Shown[] = [];
      for (const m of data.messages) {
        if (!m.keyVersion) { out.push({ id: m.id, senderId: m.senderId, createdAt: m.createdAt, text: m.text ?? "", locked: false, legacy: true }); continue; }
        const k = keys.current.get(m.keyVersion);
        let t = "";
        try { if (k) t = await c.openText(k, data.conversation.id, m.keyVersion, JSON.parse(m.body!)); } catch { t = ""; }
        out.push({ id: m.id, senderId: m.senderId, createdAt: m.createdAt, text: t, locked: !t, legacy: false });
      }
      setShown(out);
      // A member's browser shares the key with anyone who joined or reset their passcode since.
      if (data.mode === "member" && identity && data.conversation.keyVersion) {
        const add: Parameters<typeof addKeyCopies>[1] = [];
        for (const [version, raw] of keys.current) {
          const miss = missingCopies(version, data.members, data.wrapIndex, data.schoolKey?.fingerprint ?? null);
          for (const p of miss.people) add.push({ version, userId: p.userId, fingerprint: p.fingerprint!, wrap: await c.wrapTo(raw, p.publicKey!) });
          if (miss.safeguarding && data.schoolKey) add.push({ version, userId: null, fingerprint: data.schoolKey.fingerprint, wrap: await c.wrapTo(raw, data.schoolKey.publicKey) });
        }
        if (add.length) { const r = await addKeyCopies(data.conversation.id, add); if (r.ok) void load(); }
      }
    })();
  }, [data, identity, outsideKey, load]);

  const onKey = useCallback((k: CryptoKey, s: { identity: { publicKey: string; fingerprint: string } | null }) => {
    if (s.identity) setIdentity({ key: k, publicKey: s.identity.publicKey, fingerprint: s.identity.fingerprint });
  }, []);

  async function unlockOutside(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const u = data!.unlock!;
      const mine = await c.unlockPrivate(u.identity.lockedPrivate, pass);
      const held = await c.privateFromBytes(await c.unwrapWith(u.holderWrap, mine));
      setOutsideKey(u.platformWrap ? await c.privateFromBytes(await c.unwrapWith(u.platformWrap, held)) : held);
      setPass("");
    } catch { setErr(t("That passcode didn't work, or your copy of the key is out of date.")); } finally { setBusy(false); }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !identity || !text.trim()) return;
    setBusy(true); setNote("");
    try {
      // The content filter runs here, before the message is locked (the server can no longer read it).
      const r = screen(text.trim(), data.filter);
      if (r.flag || r.action !== "allow") {
        const f = r.flag ?? { category: r.categories[0] ?? "other", severity: "normal" as const };
        if (r.flag) await reportFlag(data.conversation.id, { category: f.category, severity: f.severity, excerpt: text.trim().slice(0, 300), action: r.action });
      }
      if (r.action === "block") { setNote(r.reason ?? t("This message can't be sent.")); return; }
      let version = data.conversation.keyVersion;
      let key = version ? keys.current.get(version) : undefined;
      if (!version || !key) {
        if (!data.schoolKey) { setNote(t("Encrypted chat isn't set up for your school yet.")); return; }
        if (version && !key) { setNote(t("You don't have this chat's key yet. It arrives when someone else in the chat opens it.")); return; }
        version = (version ?? 0) + 1;
        const raw = c.newConversationKey();
        const wraps: { userId: string | null; fingerprint: string; wrap: c.Wrapped }[] = [{ userId: null, fingerprint: data.schoolKey.fingerprint, wrap: await c.wrapTo(raw, data.schoolKey.publicKey) }];
        for (const m of data.members) if (m.publicKey && m.fingerprint) wraps.push({ userId: m.userId, fingerprint: m.fingerprint, wrap: await c.wrapTo(raw, m.publicKey) });
        const s = await startKeyVersion(data.conversation.id, version, wraps);
        if (!s.ok) { setNote(s.error); await load(); return; }
        keys.current.set(version, raw); key = raw;
      }
      const sealed = await c.sealText(key, data.conversation.id, version, r.text);
      const sent = await sendEncrypted(data.conversation.id, version, sealed);
      if (!sent.ok) { setNote(sent.error); await load(); return; }
      setText("");
      if (r.action === "mask") setNote(t("Sent. Some words or contact details were hidden."));
      await load();
    } finally { setBusy(false); }
  }

  if (err && !data) return <p className="card text-sm text-red-700">{err}</p>;
  if (!data) return <p className="muted text-sm">{t("Loading…")}</p>;
  const nm = (u: string) => data.members.find((m) => m.userId === u)?.name ?? "Former member";
  const outside = data.mode !== "member";
  const encrypted = !!data.conversation.keyVersion;

  if (data.mode === "member" && !identity && (encrypted || data.schoolKey)) return <PasscodeGate onKey={onKey} />;
  if (outside && encrypted && !outsideKey) {
    if (!data.unlock) return <p className="card text-sm">{t("You don't hold a copy of the")}{" "}{data.mode === "support" ? "platform" : "school's safeguarding"}{" "}{t("key, so the encrypted messages can't be opened.")}</p>;
    return (
      <form onSubmit={unlockOutside} className="card space-y-3">
        <p className="text-sm">{t("Enter your own chat passcode to open this chat. Every message shown is logged")}{data.endsAt ? fill(t(" and access ends %s"), when(data.endsAt)) : ""}.</p>
        <input type="password" className="input" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
        {err && <p className="text-sm text-red-700">{err}</p>}
        <button className="btn" disabled={busy}>{t("Open")}</button>
      </form>
    );
  }

  return (
    <div className="space-y-3">
      {outside && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{data.mode === "support" ? t("Support sign-in") : t("Safeguarding access")}{t(": every message shown is logged")}{data.endsAt ? `. Access ends ${when(data.endsAt)}` : ""}.</p>}
      <p className="muted text-xs">{encrypted ? t("Encrypted chat: messages are locked on the sender's device. The school's safeguarding lead can open them only with an open case, a second approver and a time limit, and every opening is logged.") : data.schoolKey ? t("Encryption starts with the next message.") : t("Messages are encrypted when stored. Encrypted chat starts once your school's safeguarding lead sets it up.")}</p>
      <div className="card space-y-3" data-testid="messages">
        {shown.map((m) => {
          const mine = m.senderId === data.me.userId && !outside;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : ""}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-brand-600 text-white" : "bg-stone-100"}`}>
                {!mine && <p className="text-xs font-semibold">{nm(m.senderId)}</p>}
                <p className={`whitespace-pre-wrap ${m.locked ? "italic opacity-70" : ""}`}>{m.locked ? t("Locked message. The key arrives when someone in the chat opens it.") : m.text}</p>
                <p className={`text-[10px] ${mine ? "text-brand-100" : "text-stone-500"}`}>{when(m.createdAt)}</p>
              </div>
            </div>
          );
        })}
        {!shown.length && <p className="muted text-sm">{t("No messages yet.")}</p>}
        {!outside && (() => {
          const lastMine = [...shown].reverse().find((m) => m.senderId === data.me.userId);
          const others = data.members.filter((m) => m.userId !== data.me.userId).length;
          const seen = data.live.seenBy.length;
          return lastMine && seen > 0 && shown[shown.length - 1]?.id === lastMine.id
            ? <p className="text-right text-[11px] text-stone-500" data-testid="seen">{others === 1 ? t("Seen") : fill(t("Seen by %s"), seen === others ? "everyone" : data.live.seenBy.map(nm).join(", "))}</p> : null;
        })()}
      </div>
      {!outside && (data.live.typing.length > 0 || data.live.online.length > 0) && (
        <p className="text-xs text-stone-500" data-testid="presence">
          {data.live.typing.length > 0 ? `${data.live.typing.map(nm).join(", ")} ${data.live.typing.length === 1 ? "is" : "are"} typing…` : fill(t("Online now: %s"), data.live.online.map(nm).join(", "))}
        </p>
      )}
      {data.me.canPost && (encrypted || data.schoolKey) && identity && (
        <form onSubmit={send} className="flex items-end gap-2">
          <div className="flex-1"><label htmlFor="body" className="sr-only">{t("Message")}</label>
            <textarea id="body" className="input min-h-12" placeholder={t("Write a message")} value={text} onChange={(e) => onType(e.target.value)} maxLength={2000} required /></div>
          <button className="btn" disabled={busy}>{busy ? t("Sending…") : t("Send")}</button>
        </form>
      )}
      {data.me.canPost && !encrypted && !data.schoolKey && legacySend}
      {note && <p className="text-sm">{note}</p>}
      {outside && <button className="btn-secondary btn-sm" onClick={() => void load()}>{t("Load new messages")}</button>}
    </div>
  );
}
