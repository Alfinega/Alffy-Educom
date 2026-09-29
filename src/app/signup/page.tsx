"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export default function SignUp() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 12) {
      setError("Password must be at least 12 characters.");
      return;
    }
    setBusy(true);
    try {
      const res = await authClient.signUp.email({ name, email, password });
      if (res.error) {
        setError(res.error.message ?? "Sign-up failed.");
        return;
      }
      setDone(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-full flex-1 items-center justify-center bg-zinc-50 px-6 font-sans dark:bg-black">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Create your account
        </h1>
        {done ? (
          <p className="mt-3 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            Account created — check your email for the verification link, then{" "}
            <Link href="/signin" className="font-medium text-indigo-600 dark:text-indigo-400">
              sign in
            </Link>
            .
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              12+ character password, screened against breach databases.
            </p>
            {error ? (
              <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
                {error}
              </p>
            ) : null}
            <form onSubmit={submit} className="mt-6 space-y-4">
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                autoComplete="name"
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-4 py-2.5 dark:border-zinc-700"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                autoComplete="email"
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-4 py-2.5 dark:border-zinc-700"
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 12 characters)"
                autoComplete="new-password"
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-4 py-2.5 dark:border-zinc-700"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full cursor-pointer rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
              >
                {busy ? "Creating…" : "Create account"}
              </button>
            </form>
          </>
        )}
        <p className="mt-5 text-center text-sm text-zinc-600 dark:text-zinc-400">
          <Link href="/" className="font-medium text-indigo-600 dark:text-indigo-400">
            ← Back to home
          </Link>
        </p>
      </div>
    </main>
  );
}
