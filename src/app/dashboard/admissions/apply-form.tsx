"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function ApplyForm() {
  const router = useRouter();
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState({
    studentName: "",
    email: "",
    phone: "",
    classId: "",
    guardianName: "",
    guardianPhone: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setClasses(j.classes ?? []))
      .catch(() => null);
  }, []);

  const input =
    "w-full rounded-xl bg-white/5 px-3 py-2 text-sm text-zinc-100 ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-violet-500/60";

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <input
        value={form.studentName}
        onChange={(e) => setForm((f) => ({ ...f, studentName: e.target.value }))}
        placeholder="Student full name *"
        className={input}
      />
      <select
        value={form.classId}
        onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}
        className={input}
      >
        <option value="">Class (optional)</option>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input
        value={form.email}
        onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
        placeholder="Student email"
        className={input}
      />
      <input
        value={form.phone}
        onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
        placeholder="Student phone"
        className={input}
      />
      <input
        value={form.guardianName}
        onChange={(e) => setForm((f) => ({ ...f, guardianName: e.target.value }))}
        placeholder="Guardian name"
        className={input}
      />
      <input
        value={form.guardianPhone}
        onChange={(e) => setForm((f) => ({ ...f, guardianPhone: e.target.value }))}
        placeholder="Guardian phone"
        className={input}
      />
      <div className="sm:col-span-2">
        {error ? <p className="mb-2 text-sm text-red-400">{error}</p> : null}
        <button
          disabled={busy || !form.studentName.trim()}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const res = await fetch("/api/applications", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  studentName: form.studentName.trim(),
                  email: form.email || undefined,
                  phone: form.phone || undefined,
                  classId: form.classId || undefined,
                  guardianName: form.guardianName || undefined,
                  guardianPhone: form.guardianPhone || undefined,
                }),
              });
              const j = await res.json().catch(() => null);
              if (!res.ok) throw new Error(j?.error ?? "Could not lodge");
              setForm({
                studentName: "",
                email: "",
                phone: "",
                classId: "",
                guardianName: "",
                guardianPhone: "",
              });
              router.refresh();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not lodge");
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Lodging…" : "Lodge application"}
        </button>
      </div>
    </div>
  );
}
