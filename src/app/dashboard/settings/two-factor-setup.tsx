"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

type EnableData = { totpURI?: string; backupCodes?: string[] };

export function TwoFactorSetup({ enabled }: { enabled: boolean }) {
  const [on, setOn] = useState(enabled);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<EnableData | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setError(null);
    setBusy(true);
    try {
      const res = await authClient.twoFactor.enable({ password });
      if (res.error) {
        setError(res.error.message ?? "Could not start setup.");
        return;
      }
      setPending((res.data ?? {}) as EnableData);
    } finally {
      setBusy(false);
    }
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await authClient.twoFactor.verifyTotp({ code });
      if (res.error) {
        setError(res.error.message ?? "Invalid code.");
        return;
      }
      setBackupCodes(pending?.backupCodes ?? null);
      setPending(null);
      setCode("");
      setOn(true);
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setError(null);
    setBusy(true);
    try {
      const res = await authClient.twoFactor.disable({ password });
      if (res.error) {
        setError(res.error.message ?? "Could not disable.");
        return;
      }
      setOn(false);
      setPassword("");
    } finally {
      setBusy(false);
    }
  }

  if (backupCodes) {
    return (
      <div>
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          Save these backup codes — each works once:
        </p>
        <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm">
          {backupCodes.map((c) => (
            <li
              key={c}
              className="rounded-lg bg-zinc-100 px-3 py-2 dark:bg-zinc-900"
            >
              {c}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setBackupCodes(null)}
          className="mt-4 cursor-pointer rounded-full bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Done
        </button>
      </div>
    );
  }

  if (pending?.totpURI) {
    return (
      <form onSubmit={confirm} className="space-y-4">
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          Scan this URI with your authenticator app (or enter it manually),
          then type the 6-digit code:
        </p>
        <code className="block rounded-xl bg-zinc-100 p-3 text-xs break-all dark:bg-zinc-900">
          {pending.totpURI}
        </code>
        {error ? (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </p>
        ) : null}
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="123456"
          inputMode="numeric"
          autoComplete="one-time-code"
          className="w-full rounded-xl border border-zinc-300 bg-transparent px-4 py-2.5 text-center text-2xl tracking-widest dark:border-zinc-700"
        />
        <button
          type="submit"
          disabled={busy}
          className="cursor-pointer rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {busy ? "Verifying…" : "Verify & enable"}
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Status:{" "}
        <span className="font-semibold text-zinc-900 dark:text-zinc-50">
          {on ? "enabled" : "disabled"}
        </span>
      </p>
      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      ) : null}
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Confirm your password"
        autoComplete="current-password"
        className="w-full max-w-sm rounded-xl border border-zinc-300 bg-transparent px-4 py-2.5 dark:border-zinc-700"
      />
      {on ? (
        <div>
          <button
            type="button"
            onClick={disable}
            disabled={busy || !password}
            className="cursor-pointer rounded-full border border-zinc-300 px-5 py-2 text-sm font-medium disabled:opacity-50 dark:border-zinc-700"
          >
            {busy ? "…" : "Disable two-factor"}
          </button>
        </div>
      ) : (
        <div>
          <button
            type="button"
            onClick={start}
            disabled={busy || !password}
            className="cursor-pointer rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {busy ? "…" : "Enable two-factor"}
          </button>
        </div>
      )}
    </div>
  );
}
