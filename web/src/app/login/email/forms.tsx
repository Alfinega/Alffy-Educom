"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { sendEmailSignIn, signInWithEmailCode } from "../actions";

export function EmailSignIn() {
  const [email, setEmail] = useState("");
  const [sentCode, setSentCode] = useState(false);
  return (
    <div className="space-y-4">
      <ActionForm action={sendEmailSignIn} className="card space-y-4">
        {(state) => (<>
          <div><label className="label" htmlFor="es-email">Email</label>
            <input className="input py-2.5" id="es-email" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button name="how" value="code" className="btn w-full" onClick={() => setSentCode(true)}>Email me a code</button>
            <button name="how" value="link" className="btn-secondary w-full" onClick={() => setSentCode(false)}>Email me a link</button>
          </div>
          {state?.ok && <p className="text-sm text-brand-800" role="status">{state.ok}</p>}
          {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
        </>)}
      </ActionForm>
      {sentCode && (
        <ActionForm action={signInWithEmailCode} className="card space-y-4">
          <input type="hidden" name="email" value={email} />
          <div><label className="label" htmlFor="es-code">Code from the email</label>
            <input className="input text-center text-lg tracking-widest" id="es-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></div>
          <Submit className="btn w-full">Sign in</Submit>
        </ActionForm>
      )}
    </div>
  );
}
