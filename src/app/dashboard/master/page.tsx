import { requireSession } from "@/lib/session";
import { getPlatformStats } from "@/lib/dashboard-stats";
import { Hero, Panel, StatCard, TwoFactorNudge } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function MasterDashboard() {
  const session = await requireSession([
    "system_master",
    "system_admin",
    "system_operator",
  ]);
  const { userCount, byRole, institutions, sessions, audit24h, banned, newest, recentAudit } =
    await getPlatformStats();

  return (
    <>
      <Hero
        eyebrow="Alfinega operations"
        title={`Welcome back, ${session.user.name.split(" ")[0]}`}
        body="Track every institution, monitor account momentum, and steer the platform toward stronger global outcomes."
        badge={`${userCount} total users · ${banned} banned`}
      />
      {!session.user.twoFactorEnabled ? <TwoFactorNudge /> : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Institutions"
          value={String(institutions)}
          sub="across all regions"
          icon="building"
        />
        <StatCard
          label="Active sessions"
          value={String(sessions)}
          sub="right now"
          icon="bolt"
        />
        <StatCard
          label="Audit events · 24h"
          value={String(audit24h)}
          sub="immutable trail"
          icon="shield"
        />
        <StatCard
          label="Banned accounts"
          value={String(banned)}
          sub="enforcement total"
          icon="out"
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Users by role">
          <ul className="space-y-2.5">
            {byRole.map((r) => (
              <li
                key={r.role ?? "unset"}
                className="flex items-center justify-between text-sm"
              >
                <span className="text-zinc-400">
                  {(r.role ?? "unset").replaceAll("_", " ")}
                </span>
                <span className="font-bold text-zinc-50">{r._count}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Newest users">
          <ul className="space-y-2.5">
            {newest.map((u) => (
              <li key={u.email} className="text-sm">
                <span className="font-medium text-zinc-100">{u.name}</span>{" "}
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
              className="flex flex-wrap gap-x-3 font-mono text-xs text-zinc-400"
            >
              <span>{a.createdAt.toLocaleString()}</span>
              <span className="font-semibold text-zinc-200">{a.action}</span>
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
