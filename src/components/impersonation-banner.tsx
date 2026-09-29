"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ImpersonationBanner({ subjectName }: { subjectName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function stop() {
    setBusy(true);
    await fetch("/api/auth/stop-impersonate", { method: "POST" });
    router.push("/dashboard");
    router.refresh();
  }
  return (
    <div className="bg-amber-500 px-6 py-2 text-center text-sm font-semibold text-black">
      Acting as {subjectName} — every action is audit-logged.{" "}
      <button
        type="button"
        onClick={stop}
        disabled={busy}
        className="ml-2 cursor-pointer underline disabled:opacity-50"
      >
        {busy ? "Stopping…" : "Stop impersonating"}
      </button>
    </div>
  );
}
