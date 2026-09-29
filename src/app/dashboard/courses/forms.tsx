"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const input =
  "w-full rounded-xl bg-white/5 px-3 py-2 text-sm text-zinc-100 ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-violet-500/60";

export function CourseCreateForm({
  programs,
}: {
  programs: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    code: "",
    title: "",
    description: "",
    programId: "",
    capacity: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2.5">
        <input
          value={form.code}
          onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
          placeholder="Code * e.g. MTH101"
          className={input}
        />
        <input
          value={form.capacity}
          onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
          placeholder="Cap (blank = ∞)"
          inputMode="numeric"
          className={input}
        />
      </div>
      <input
        value={form.title}
        onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
        placeholder="Title *"
        className={input}
      />
      <textarea
        value={form.description}
        onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        placeholder="Description"
        rows={2}
        className={input}
      />
      <select
        value={form.programId}
        onChange={(e) => setForm((f) => ({ ...f, programId: e.target.value }))}
        className={input}
      >
        <option value="">No program</option>
        {programs.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        disabled={busy || !form.code.trim() || !form.title.trim()}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const res = await fetch("/api/courses", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                code: form.code.trim(),
                title: form.title.trim(),
                description: form.description || undefined,
                programId: form.programId || undefined,
                capacity: form.capacity ? Number(form.capacity) : undefined,
              }),
            });
            const j = await res.json().catch(() => null);
            if (!res.ok) throw new Error(j?.error ?? "Create failed");
            setForm({ code: "", title: "", description: "", programId: "", capacity: "" });
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Create failed");
          } finally {
            setBusy(false);
          }
        }}
        className="w-full rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Creating…" : "Create course (DRAFT)"}
      </button>
    </div>
  );
}

export function ProgramCreateForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [stage, setStage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-2.5">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Program name * e.g. Primary Science"
        className={input}
      />
      <input
        value={stage}
        onChange={(e) => setStage(e.target.value)}
        placeholder="Stage (optional) e.g. PRIMARY"
        className={input}
      />
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        disabled={busy || !name.trim()}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const res = await fetch("/api/programs", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ name: name.trim(), stage: stage || undefined }),
            });
            const j = await res.json().catch(() => null);
            if (!res.ok) throw new Error(j?.error ?? "Create failed");
            setName("");
            setStage("");
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Create failed");
          } finally {
            setBusy(false);
          }
        }}
        className="w-full rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-zinc-100 disabled:opacity-50"
      >
        {busy ? "Creating…" : "Create program"}
      </button>
    </div>
  );
}
