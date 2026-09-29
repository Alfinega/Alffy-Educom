// Course manage island: publish/archive (staff), modules edit (staff),
// enrol/withdraw (student), complete/withdraw rows (staff via studentId prompt).
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const STAFF = ["system_master", "system_admin", "institution_admin", "hod", "teacher"];

export function CourseManage({
  id,
  status,
  role,
  mineStatus,
  modules,
}: {
  id: string;
  status: string;
  role: string;
  mineStatus: string | null;
  modules: { title: string; content: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mods, setMods] = useState(
    modules.length > 0 ? modules : [{ title: "", content: "" }]
  );
  const staff = STAFF.includes(role);

  async function call(url: string, init: RequestInit) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, init);
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error ?? "Request failed");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
        <h2 className="text-lg font-semibold text-zinc-50">Enrolment</h2>
        {mineStatus ? (
          <p className="mt-2 text-sm text-zinc-300">
            Your seat: <strong>{mineStatus}</strong>
          </p>
        ) : (
          <p className="mt-2 text-sm text-zinc-400">
            {status === "PUBLISHED"
              ? "You are not enrolled in this course."
              : "Enrolment opens when the course is PUBLISHED."}
          </p>
        )}
        <div className="mt-3 flex gap-2">
          {!mineStatus && status === "PUBLISHED" ? (
            <button
              disabled={busy}
              onClick={() =>
                call(`/api/courses/${id}/enrol`, { method: "POST" })
              }
              className="rounded-xl bg-violet-500 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              Enrol me
            </button>
          ) : null}
          {mineStatus === "ENROLLED" ? (
            <button
              disabled={busy}
              onClick={() =>
                call(`/api/courses/${id}/enrol`, { method: "DELETE" })
              }
              className="rounded-xl bg-white/10 px-3 py-1.5 text-sm text-zinc-100 disabled:opacity-50"
            >
              Withdraw
            </button>
          ) : null}
        </div>
      </section>

      {staff ? (
        <section className="rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10">
          <h2 className="text-lg font-semibold text-zinc-50">Lifecycle</h2>
          <p className="mt-1 text-sm text-zinc-400">Current: {status}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {status === "DRAFT" ? (
              <button
                disabled={busy}
                onClick={() =>
                  call(`/api/courses/${id}`, {
                    method: "PATCH",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ status: "PUBLISHED" }),
                  })
                }
                className="rounded-xl bg-violet-500 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Publish
              </button>
            ) : null}
            {status === "PUBLISHED" ? (
              <button
                disabled={busy}
                onClick={() =>
                  call(`/api/courses/${id}`, {
                    method: "PATCH",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ status: "DRAFT" }),
                  })
                }
                className="rounded-xl bg-white/10 px-3 py-1.5 text-sm text-zinc-100 disabled:opacity-50"
              >
                Unpublish
              </button>
            ) : null}
            {status !== "ARCHIVED" ? (
              <button
                disabled={busy}
                onClick={() =>
                  call(`/api/courses/${id}`, {
                    method: "PATCH",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ status: "ARCHIVED" }),
                  })
                }
                className="rounded-xl bg-white/10 px-3 py-1.5 text-sm text-zinc-100 disabled:opacity-50"
              >
                Archive
              </button>
            ) : null}
          </div>
          <h3 className="mt-5 font-semibold text-zinc-100">Modules</h3>
          <div className="mt-2 space-y-2">
            {mods.map((m, i) => (
              <div key={i} className="space-y-1.5 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10">
                <input
                  value={m.title}
                  onChange={(e) =>
                    setMods((p) => p.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))
                  }
                  placeholder={`Module ${i + 1} title`}
                  className="w-full rounded-lg bg-white/5 px-2.5 py-1.5 text-sm text-zinc-100 ring-1 ring-white/10"
                />
                <textarea
                  value={m.content}
                  onChange={(e) =>
                    setMods((p) => p.map((x, j) => (j === i ? { ...x, content: e.target.value } : x)))
                  }
                  placeholder="Content (optional)"
                  rows={2}
                  className="w-full rounded-lg bg-white/5 px-2.5 py-1.5 text-sm text-zinc-100 ring-1 ring-white/10"
                />
              </div>
            ))}
            <button
              onClick={() => setMods((p) => [...p, { title: "", content: "" }])}
              className="rounded-lg bg-white/5 px-2.5 py-1 text-xs text-zinc-300"
            >
              + Add module
            </button>
          </div>
          <button
            disabled={busy}
            onClick={() =>
              call(`/api/courses/${id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ modules: mods.filter((m) => m.title.trim()) }),
              })
            }
            className="mt-3 w-full rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold text-zinc-100 disabled:opacity-50"
          >
            Save modules
          </button>
          {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
        </section>
      ) : error ? (
        <p className="text-sm text-red-400">{error}</p>
      ) : null}
    </div>
  );
}
