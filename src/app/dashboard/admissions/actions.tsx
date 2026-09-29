// Pipeline move buttons (client island).
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const NEXT: Record<string, string[]> = {
  APPLIED: ["UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
  UNDER_REVIEW: ["DOCS_MISSING", "INTERVIEW_SET", "REJECTED", "WITHDRAWN"],
  DOCS_MISSING: ["UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
  INTERVIEW_SET: ["INTERVIEW_DONE", "REJECTED", "WITHDRAWN"],
  INTERVIEW_DONE: ["PAYMENT_PENDING", "REJECTED", "WITHDRAWN"],
  PAYMENT_PENDING: ["ENROLLED", "REJECTED", "WITHDRAWN"],
  ENROLLED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export function PipelineActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const moves = NEXT[status] ?? [];
  if (moves.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {moves.map((m) => (
        <button
          key={m}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const res = await fetch(`/api/applications/${id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ status: m }),
              });
              if (!res.ok) {
                const j = await res.json().catch(() => null);
                alert(j?.error ?? "Move failed");
              } else {
                router.refresh();
              }
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-lg bg-white/5 px-2 py-0.5 text-xs text-zinc-300 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-50"
        >
          → {m.replaceAll("_", " ")}
        </button>
      ))}
    </div>
  );
}
