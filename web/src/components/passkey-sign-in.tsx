"use client";
import { useState, useSyncExternalStore } from "react";
import { browserSupportsWebAuthn, startAuthentication, WebAuthnError } from "@simplewebauthn/browser";
import { passkeySignIn, passkeySignInOptions } from "@/app/login/actions";
import { useT } from "@/lib/i18n-client";

const noop = () => () => {};

/** "Sign in with a passkey": the device shows its own fingerprint, face or PIN prompt. Hidden where the browser can't do passkeys. */
export function PasskeySignIn({ className = "btn-secondary w-full py-2.5" }: { className?: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const supported = useSyncExternalStore(noop, browserSupportsWebAuthn, () => false);
  if (!supported) return null;

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const start = await passkeySignInOptions();
      if (!start.ok) return setError(start.error);
      const answer = await startAuthentication({ optionsJSON: start.options as never });
      const done = await passkeySignIn(answer);
      if (done && !done.ok) setError(done.error);
    } catch (e) {
      // Cancelled at the device prompt, or no passkey for EDUCOM on this device.
      if (e instanceof WebAuthnError || (e instanceof Error && e.name === "NotAllowedError")) setError(t("No passkey was used. If this device has none for EDUCOM, sign in with your password."));
      else if (e && typeof e === "object" && "digest" in e) throw e; // the redirect after signing in
      else setError(t("We couldn't sign you in with a passkey. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className={className} onClick={go} disabled={busy}>{busy ? t("Waiting for your device…") : t("Sign in with a passkey")}</button>
      {error && <p role="alert" className="mt-2 text-center text-sm text-red-700">{error}</p>}
    </div>
  );
}
