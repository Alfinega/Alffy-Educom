// Status + consent actions for an enrolment record (client island).
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const NEXT: Record<string, string[]> = {
  DRAFT: ["CONSENT_GIVEN", "WITHDRAWN"],
  CONSENT_GIVEN: ["PENDING", "ACTIVE", "WITHDRAWN"],
  PENDING: ["ACTIVE", "WITHDRAWN"],
  ACTIVE: ["SUSPENDED", "GRADUATED", "WITHDRAWN"],
  SUSPENDED: ["ACTIVE", "WITHDRAWN"],
  GRADUATED: [],
  WITHDRAWN: [],
};

export function EnrolmentActions({
  id,
  status,
  consents,
  isManager,
}: {
  id: string;
  status: string;
  consents: { consentEnrolment: boolean; consentPrivacy: boolean; consentMedia: boolean };
  isManager: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [c, setC] = useState(consents);

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/enrolments/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error ?? "Update failed");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  const options = NEXT[status] ?? [];
  const managerMoves = options.filter(
    (o) => isManager || o === "CONSENT_GIVEN" || o === "WITHDRAWN"
  );

  return (
    <section className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
      <h2 className="text-lg font-semibold text-zinc-50">Move status</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {managerMoves.length === 0 ? (
          <p className="text-sm text-zinc-500">Terminal state — no moves left.</p>
        ) : (
          managerMoves.map((o) => (
            <button
              key={o}
              disabled={busy}
              onClick={() => patch({ status: o, ...c })}
              className="rounded-xl bg-violet-500 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              → {o.replaceAll("_", " ")}
            </button>
          ))
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-zinc-300">
        {(["consentEnrolment", "consentPrivacy", "consentMedia"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={c[k]}
              disabled={busy}
              onChange={(e) => setC((p) => ({ ...p, [k]: e.target.checked }))}
            />
            {k.replace("consent", "")}
          </label>
        ))}
        <button
          disabled={busy}
          onClick={() => patch(c)}
          className="rounded-xl bg-white/10 px-3 py-1.5 text-sm text-zinc-100 disabled:opacity-50"
        >
          Save consents
        </button>
      </div>
      {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
      {!isManager ? (
        <p className="mt-2 text-xs text-zinc-500">
          Only staff move records beyond consent. Students give consents and withdraw.
        </p>
      ) : null}
    </section>
  );
}
