"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ROLES } from "@/lib/permissions";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string | null;
  banned: boolean | null;
  institutionId: string | null;
  createdAt: string;
};

export type AuditRow = {
  id: string;
  createdAt: string;
  actorId: string | null;
  action: string;
  targetId: string | null;
};

async function post(path: string, body: Record<string, unknown>) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
}

export function AdminConsole({
  users,
  audit,
}: {
  users: AdminUser[];
  audit: AuditRow[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setError(null);
    setBusy(key);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-10">
      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      ) : null}
      <section>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Users ({users.length})
        </h1>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
          <table className="w-full min-w-3xl text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                {["User", "Role", "Status", "Actions"].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-3 font-semibold text-zinc-900 dark:text-zinc-50"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr
                  key={u.id}
                  className="border-b border-zinc-100 last:border-0 dark:border-zinc-900"
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-zinc-900 dark:text-zinc-50">
                      {u.name}
                    </p>
                    <p className="text-zinc-500">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      defaultValue={u.role ?? "student"}
                      disabled={busy !== null}
                      onChange={(e) =>
                        run(`role-${u.id}`, () =>
                          post("/api/admin/role", {
                            userId: u.id,
                            role: e.target.value,
                          })
                        )
                      }
                      className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    {u.banned ? (
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">
                        banned
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        active
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          run(`ban-${u.id}`, () =>
                            u.banned
                              ? post("/api/admin/ban", {
                                  userId: u.id,
                                  lift: true,
                                })
                              : post("/api/admin/ban", { userId: u.id })
                          )
                        }
                        className="cursor-pointer rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium disabled:opacity-50 dark:border-zinc-700"
                      >
                        {busy === `ban-${u.id}`
                          ? "…"
                          : u.banned
                            ? "Unban"
                            : "Ban"}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => {
                          const reason = window.prompt(
                            `Impersonate ${u.email}? A reason is required (min 8 chars).`
                          );
                          if (!reason) return;
                          run(`imp-${u.id}`, async () => {
                            await post("/api/admin/impersonate", {
                              userId: u.id,
                              reason,
                            });
                            router.push("/");
                          });
                        }}
                        className="cursor-pointer rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium disabled:opacity-50 dark:border-zinc-700"
                      >
                        {busy === `imp-${u.id}` ? "…" : "Impersonate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {users.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    No users yet — run the seed script or open sign-up.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Recent audit events
        </h2>
        <ul className="mt-4 space-y-2">
          {audit.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap gap-x-3 rounded-xl bg-zinc-100 px-4 py-2 font-mono text-xs text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
            >
              <span>{new Date(a.createdAt).toLocaleString()}</span>
              <span className="font-semibold">{a.action}</span>
              <span>actor={a.actorId?.slice(0, 8) ?? "—"}</span>
              <span>target={a.targetId?.slice(0, 8) ?? "—"}</span>
            </li>
          ))}
          {audit.length === 0 ? (
            <li className="text-sm text-zinc-500">No audit events yet.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
