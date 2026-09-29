import Link from "next/link";
import { requireSession } from "@/lib/session";
import { getPlatformStats } from "@/lib/dashboard-stats";
import { Panel, StatCard, TwoFactorNudge } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function MasterDashboard() {
  const session = await requireSession([
    "system_master",
    "system_admin",
    "system_operator",
  ]);
  const { userCount, byRole, institutions, sessions, audit24h, banned, newest, recentAudit } =
    await getPlatformStats();
  const showNudge = !session.user.twoFactorEnabled;

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Platform overview
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Alfinega operations · all institutions
        </p>
      </div>
      {showNudge ? <TwoFactorNudge /> : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Users" value={String(userCount)} hint={`${banned} banned`} />
        <StatCard label="Institutions" value={String(institutions)} />
        <StatCard label="Active sessions" value={String(sessions)} />
        <StatCard label="Audit events (24h)" value={String(audit24h)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Users by role">
          <ul className="space-y-2">
            {byRole.map((r) => (
              <li
                key={r.role ?? "unset"}
                className="flex justify-between text-sm text-zinc-700 dark:text-zinc-300"
              >
                <span>{(r.role ?? "unset").replaceAll("_", " ")}</span>
                <span className="font-semibold">{r._count}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel
          title="Newest users"
          action={
            <Link href="/admin" className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
              Open console →
            </Link>
          }
        >
          <ul className="space-y-2">
            {newest.map((u) => (
              <li key={u.email} className="text-sm text-zinc-700 dark:text-zinc-300">
                <span className="font-medium">{u.name}</span>{" "}
                <span className="text-zinc-500">
                  {u.email} · {(u.role ?? "student").replaceAll("_", " ")}
                </span>
              </li>
            ))}
            {newest.length === 0 ? (
              <li className="text-sm text-zinc-500">No users yet.</li>
            ) : null}
          </ul>
        </Panel>
      </div>
      <Panel title="Recent audit events">
        <ul className="space-y-2">
          {recentAudit.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap gap-x-3 font-mono text-xs text-zinc-700 dark:text-zinc-300"
            >
              <span>{a.createdAt.toLocaleString()}</span>
              <span className="font-semibold">{a.action}</span>
              <span>actor={a.actorId?.slice(0, 8) ?? "—"}</span>
            </li>
          ))}
          {recentAudit.length === 0 ? (
            <li className="text-sm text-zinc-500">No audit events yet.</li>
          ) : null}
        </ul>
      </Panel>
    </>
  );
}
