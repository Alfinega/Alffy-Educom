"use client";
import { useCallback, useEffect, useState } from "react";
import * as c from "@/lib/e2e/crypto";
import { cachedKey, cacheKey } from "@/lib/e2e/vault";
import { grantHolder, holderCandidates, keyStatus, saveIdentity, setUpPlatformKey, setUpSchoolKey } from "@/app/(app)/chat/e2e";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Status = Extract<Awaited<ReturnType<typeof keyStatus>>, { ok: true }>["data"];

/** Asks for the chat passcode (or sets one up) and hands back the person's opened identity key. */
export function PasscodeGate({ onKey, allowCreate = true, intro }: { onKey: (k: CryptoKey, status: Status) => void; allowCreate?: boolean; intro?: string }) {
  const t = useT();
  const [st, setSt] = useState<Status | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    (async () => {
      const r = await keyStatus();
      if (!r.ok) return setErr(r.error);
      setSt(r.data);
      if (r.data.identity) {
        const k = await cachedKey(r.data.userId, r.data.identity.fingerprint);
        if (k) onKey(k, r.data);
      }
    })();
  }, [onKey]);

  if (err && !st) return <p className="text-sm text-red-700">{err}</p>;
  if (!st) return <p className="muted text-sm">{t("Opening encrypted chat…")}</p>;
  if (st.supportSession && !st.identity && allowCreate) return <p className="muted text-sm">{t("This person hasn't set up encrypted chat.")}</p>;

  async function unlock(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const k = await c.unlockPrivate(st!.identity!.lockedPrivate, pass);
      await cacheKey(st!.userId, st!.identity!.fingerprint, k);
      onKey(k, st!);
    } catch { setErr(t("That passcode didn't work.")); } finally { setBusy(false); }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (pass.length < c.MIN_PASSCODE) return setErr(fill(t("Use at least %s characters."), c.MIN_PASSCODE));
    if (pass !== again) return setErr(t("The two passcodes don't match."));
    setBusy(true);
    try {
      const kp = await c.newKeyPair();
      const locked = await c.lockPrivate(kp.privateKey, pass);
      const r = await saveIdentity({ publicKey: kp.publicKey, lockedPrivate: locked });
      if (!r.ok) return setErr(r.error);
      const k = await c.unlockPrivate(locked, pass);
      await cacheKey(st!.userId, r.data.fingerprint, k);
      const next = { ...st!, identity: { publicKey: kp.publicKey, fingerprint: r.data.fingerprint, lockedPrivate: locked }, holdsSchoolKey: false };
      setSt(next); onKey(k, next);
    } finally { setBusy(false); }
  }

  if (!st.identity || resetting) {
    if (!allowCreate) return <p className="muted text-sm">{t("Set up your chat passcode in Chat first.")}</p>;
    return (
      <form onSubmit={create} className="card space-y-3">
        <h2 className="font-semibold">{resetting ? t("Choose a new chat passcode") : t("Set up encrypted chat")}</h2>
        <p className="muted text-sm">{intro ?? t("Your messages are locked on this device before they're sent. Choose a passcode only you know. EDUCOM can't see it or reset it.")}</p>
        {resetting && <p className="rounded bg-amber-50 p-2 text-sm text-amber-900">{t("Older encrypted messages stay locked until someone else in each chat opens it again, which shares the key with your new passcode.")}</p>}
        <input type="password" className="input" placeholder={fill(t("Passcode (at least %s characters)"), c.MIN_PASSCODE)} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
        <input type="password" className="input" placeholder={t("Same passcode again")} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        {err && <p className="text-sm text-red-700">{err}</p>}
        <button className="btn" disabled={busy}>{busy ? t("Setting up…") : t("Save passcode")}</button>
      </form>
    );
  }
  return (
    <form onSubmit={unlock} className="card space-y-3">
      <h2 className="font-semibold">{t("Enter your chat passcode")}</h2>
      <p className="muted text-sm">{t("Asked once on each device.")}</p>
      <input type="password" className="input" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
      {err && <p className="text-sm text-red-700">{err}</p>}
      <div className="flex items-center gap-3">
        <button className="btn" disabled={busy}>{busy ? t("Opening…") : t("Open")}</button>
        {allowCreate && !st.supportSession && <button type="button" className="text-sm text-stone-500 underline" onClick={() => { setResetting(true); setPass(""); setErr(""); }}>{t("Forgot it?")}</button>}
      </div>
    </form>
  );
}

/** Safeguarding key (school) or platform key (EDUCOM): create it once, then give copies to other leads or System Masters. */
export function KeyAdmin({ scope }: { scope: "school" | "platform" }) {
  const t = useT();
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [st, setSt] = useState<Status | null>(null);
  const [msg, setMsg] = useState("");
  const [people, setPeople] = useState<{ userId: string; name: string; publicKey: string | null; fingerprint: string | null; holds: boolean }[] | null>(null);
  const [myWrap, setMyWrap] = useState<c.Wrapped | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const r = await holderCandidates(scope);
    if (r.ok) { setPeople(r.data.people); setMyWrap(r.data.myWrap); } else setPeople(null);
  }, [scope]);
  const onKey = useCallback((k: CryptoKey, s: Status) => { setKey(k); setSt(s); void refresh(); }, [refresh]);

  if (!key || !st) return <PasscodeGate onKey={onKey} intro="You need your own chat passcode to hold this key." />;
  const exists = scope === "school" ? !!st.schoolKey : !!st.platformKey;
  const canCreate = scope === "school" ? st.canSetUpSchoolKey : st.canSetUpPlatformKey;

  async function create() {
    setBusy(true); setMsg("");
    try {
      const kp = await c.newKeyPair();
      const raw = await c.privateBytes(kp.privateKey);
      const holderWrap = await c.wrapTo(raw, st!.identity!.publicKey);
      const r = scope === "platform"
        ? await setUpPlatformKey({ publicKey: kp.publicKey, holderWrap })
        : await setUpSchoolKey({ publicKey: kp.publicKey, holderWrap, platformWrap: await c.wrapTo(raw, st!.platformKey!.publicKey) });
      if (!r.ok) return setMsg(r.error);
      setMsg(t("Key created. You hold the first copy."));
      const s2 = await keyStatus(); if (s2.ok) setSt(s2.data);
      await refresh();
    } finally { setBusy(false); }
  }
  async function grant(p: { userId: string; name: string; publicKey: string | null; fingerprint: string | null }) {
    if (!myWrap || !p.publicKey || !p.fingerprint) return;
    setBusy(true); setMsg("");
    try {
      const raw = await c.unwrapWith(myWrap, key!);
      const r = await grantHolder({ scope, userId: p.userId, fingerprint: p.fingerprint, wrap: await c.wrapTo(raw, p.publicKey) });
      setMsg(r.ok ? fill(t("%s now holds a copy."), r.data.name) : r.error);
      await refresh();
    } catch { setMsg(t("Your copy of the key couldn't be opened. Ask another holder to give you a new copy.")); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      {!exists && canCreate && (scope === "platform" || st.platformKey) && <button className="btn" disabled={busy} onClick={create}>{t("Create the")}{" "}{scope === "school" ? "safeguarding" : "platform"} key</button>}
      {!exists && scope === "school" && !st.platformKey && <p className="muted text-sm">{t("EDUCOM has to create its platform key first.")}</p>}
      {exists && !people && <p className="muted text-sm">{t("You don't hold a copy of this key. Ask someone who does to give you one.")}</p>}
      {people && (
        <ul className="divide-y text-sm">{people.map((p) => (
          <li key={p.userId} className="flex items-center justify-between py-2"><span>{p.name}</span>
            {p.holds ? <span className="badge">{t("holds a copy")}</span> : p.fingerprint ? <button className="btn-secondary btn-sm" disabled={busy} onClick={() => grant(p)}>{t("Give a copy")}</button> : <span className="muted text-xs">{t("no chat passcode yet")}</span>}
          </li>))}</ul>
      )}
      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}
