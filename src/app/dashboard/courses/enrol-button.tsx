"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function EnrolButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await fetch(`/api/courses/${id}/enrol`, { method: "POST" });
          const j = await res.json().catch(() => null);
          if (!res.ok) alert(j?.error ?? "Enrol failed");
          else router.refresh();
        } finally {
          setBusy(false);
        }
      }}
      className="shrink-0 rounded-xl bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
    >
      {busy ? "…" : "Enrol"}
    </button>
  );
}
