import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { ROLE_LABEL, STRIKES } from "@/lib/rbac";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Users") };
}
const when = (d: Date | null) => d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Kampala" }) : "Never";

export default async function Users({ searchParams }: PageProps<"/users">) {
  const { t } = await getT();
  const ctx = await requirePage("members.manage", "users.discipline");
  const q = String((await searchParams).q ?? "").trim().toLowerCase();
  const rows = await db.select({ m: s.memberships, u: s.users }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.memberships.schoolId, ctx.school.id), isNull(s.users.deletedAt))).orderBy(asc(s.users.name));
  const people = [...new Map(rows.map((r) => [r.u.id, { u: r.u, ms: rows.filter((x) => x.u.id === r.u.id).map((x) => x.m) }])).values()]
    .filter((p) => !q || p.u.name.toLowerCase().includes(q) || p.u.email.includes(q));
  const ids = people.map((p) => p.u.id);
  const sanctions = ids.length ? await db.select().from(s.userSanctions).where(and(inArray(s.userSanctions.userId, ids), isNull(s.userSanctions.liftedAt),
    or(isNull(s.userSanctions.expiresAt), gt(s.userSanctions.expiresAt, new Date())), or(isNull(s.userSanctions.schoolId), eq(s.userSanctions.schoolId, ctx.school.id)))) : [];
  const now = new Date();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h1">{t("Users")}</h1><p className="muted">{people.length}{" "}{t("people in")}{" "}{ctx.school.name}{t(". Add staff and students with Add user; manage passwords, two-step sign-in, sessions and strikes here.")}</p></div>
        <form className="flex gap-2"><Link href="/users/new" className="btn">{t("Add user")}</Link><input name="q" defaultValue={q} placeholder={t("Search name or email")} className="input w-56" /><button className="btn-secondary">{t("Search")}</button></form>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("Name")}</th><th>{t("Role")}</th><th>{t("Last sign-in")}</th><th>{t("Two-step")}</th><th>{t("Status")}</th><th></th></tr></thead>
          <tbody>{people.map(({ u, ms }) => {
            const mine = sanctions.filter((x) => x.userId === u.id).sort((a, b) => b.level - a.level);
            return (
              <tr key={u.id}>
                <td><div className="font-medium">{u.name}</div><div className="text-xs text-stone-500">{u.email}</div></td>
                <td className="text-xs">{ms.map((m) => ROLE_LABEL[m.role] + (m.department ? ` · ${m.department}` : "") + (m.attributes.safeguardingLead ? " · Safeguarding lead" : "")).join(", ")}</td>
                <td className="text-xs">{when(u.lastLoginAt)}</td>
                <td className="text-xs">{u.twoFactorEnabled ? <span className="badge bg-green-100 text-green-800">{t("On")}</span> : u.mfaRequired ? <span className="badge bg-amber-100 text-amber-800">{t("Required, not set up")}</span> : t("Off")}</td>
                <td className="space-x-1 text-xs">
                  {u.lockedUntil && u.lockedUntil > now && <span className="badge bg-red-100 text-red-800">{t("Locked out (failed sign-ins)")}</span>}
                  {u.mustChangePassword && <span className="badge">{t("Temporary password")}</span>}
                  {mine.map((x) => <span key={x.id} className={`badge ${x.level >= 3 ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{STRIKES[x.level]}</span>)}
                </td>
                <td>{u.id !== ctx.user.id && <Link href={`/users/${u.id}`} className="btn-secondary btn-sm">{t("Manage")}</Link>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </div>
  );
}
