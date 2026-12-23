"use client";
import { useState, useSyncExternalStore } from "react";
import { browserSupportsWebAuthn, startRegistration, WebAuthnError } from "@simplewebauthn/browser";
import { passkeyAddFinish, passkeyAddOptions } from "./passkey-actions";
import { useT } from "@/lib/i18n-client";

const noop = () => () => {};

/** Add a passkey: the password, then the device's own prompt. */
export function PasskeyAdd() {
  const t = useT();
  const supported = useSyncExternalStore(noop, browserSupportsWebAuthn, () => true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function add(fd: FormData) {
    setBusy(true);
    setMsg(null);
    try {
      const start = await passkeyAddOptions(String(fd.get("password") ?? ""));
      if (!start.ok) return setMsg({ ok: false, text: start.error });
      const answer = await startRegistration({ optionsJSON: start.options as never });
      const done = await passkeyAddFinish(answer, String(fd.get("name") ?? ""));
      setMsg(done.ok ? { ok: true, text: done.message ?? t("Passkey added.") } : { ok: false, text: done.error });
    } catch (e) {
      if (e instanceof WebAuthnError && e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") setMsg({ ok: false, text: t("This device already has a passkey for your account.") });
      else if (e instanceof WebAuthnError || (e instanceof Error && e.name === "NotAllowedError")) setMsg({ ok: false, text: t("No passkey was made. Try again when you're ready to use your fingerprint, face or PIN.") });
      else setMsg({ ok: false, text: t("That passkey couldn't be added. Try again.") });
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return <p className="muted text-xs">{t("This browser can't make passkeys. Try a recent Chrome, Safari, Edge or Firefox.")}</p>;
  return (
    <form action={add} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div><label className="label" htmlFor="pk-name">{t("Name it")}</label><input id="pk-name" name="name" className="input" maxLength={60} placeholder={t("e.g. My phone")} /></div>
      <div><label className="label" htmlFor="pk-pw">{t("Your password")}</label><input id="pk-pw" name="password" type="password" autoComplete="current-password" className="input" required /></div>
      <button className="btn" disabled={busy}>{busy ? t("Waiting for your device…") : t("Add a passkey")}</button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm sm:col-span-3 ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
    </form>
  );
}
