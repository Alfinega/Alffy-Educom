import type { Metadata } from "next";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { PERM_GROUPS, ROLE_LABEL } from "@/lib/rbac";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { QuickForm, RowAction } from "@/components/quick-form";
import { assignRole, deleteRole, saveRole } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Roles") };
}

async function RoleEditor({ role }: { role?: { id: string; name: string; description: string | null; perms: string[] } }) {
  const { t } = await getT();
  return (
    <ActionForm action={saveRole} resetOnSuccess={!role} className="card space-y-3">
      <>
        <h2 className="font-semibold">{role ? fill(t("Edit “%s”"), role.name) : t("New role")}</h2>
        {role && <input type="hidden" name="id" value={role.id} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor={`name-${role?.id ?? "new"}`}>{t("Name")}</label><input id={`name-${role?.id ?? "new"}`} name="name" className="input" defaultValue={role?.name} required /><FormFieldError name="name" /></div>
          <div><label className="label" htmlFor={`desc-${role?.id ?? "new"}`}>{t("What it's for")}</label><input id={`desc-${role?.id ?? "new"}`} name="description" className="input" defaultValue={role?.description ?? ""} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PERM_GROUPS.map((g) => (
            <fieldset key={g.group} className="rounded-lg border border-stone-200 p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-stone-500">{t(g.group)}</legend>
              {g.perms.map((p) => (
                <label key={p.perm} className="flex items-center gap-2 py-0.5 text-sm"><input type="checkbox" name="perms" value={p.perm} defaultChecked={role?.perms.includes(p.perm)} /> {t(p.label)}</label>
              ))}
            </fieldset>
          ))}
        </div>
        <FormFieldError name="perms" />
        <Submit>{role ? t("Save changes") : t("Create role")}</Submit>
      </>
    </ActionForm>
  );
}

export default async function Roles() {
  const { t } = await getT();
  const ctx = await requirePage("roles.manage");
  const roles = await db.select().from(s.customRoles).where(eq(s.customRoles.schoolId, ctx.school.id)).orderBy(asc(s.customRoles.name));
  const staff = await db.select({ m: s.memberships, name: s.users.name }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.memberships.schoolId, ctx.school.id), inArray(s.memberships.role, ["staff", "hod"]))).orderBy(asc(s.users.name));
  const links = roles.length ? await db.select().from(s.membershipRoles).where(inArray(s.membershipRoles.roleId, roles.map((r) => r.id))) : [];
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Roles")}</h1><p className="muted">{t("Built-in roles (Institution Admin, HOD, Staff, Student, Parent) are fixed. Custom roles add permissions on top of a staff member's built-in role, for example “Exams officer” or “Deputy bursar”. Managing users, roles, settings and safety stays with the Institution Admin.")}</p></div>
      <RoleEditor />
      {roles.map((r) => {
        const holders = links.filter((l) => l.roleId === r.id).map((l) => staff.find((x) => x.m.id === l.membershipId)).filter((x) => !!x);
        return (
          <div key={r.id} className="space-y-2">
            <RoleEditor role={r} />
            <div className="card flex flex-wrap items-center gap-2 text-sm">
              <b>{t("Held by:")}</b>{holders.length ? holders.map((h) => <span key={h.m.id} className="badge flex items-center gap-1">{h.name}<RowAction action={assignRole} hidden={{ membershipId: h.m.id, roleId: r.id, op: "remove" }} label="×" className="text-xs text-stone-500" /></span>) : <span className="muted">{t("nobody yet")}</span>}
              <span className="ml-auto"><RowAction action={deleteRole} hidden={{ id: r.id }} label={t("Delete role")} className="text-xs text-red-600" /></span>
            </div>
            <QuickForm action={assignRole} hidden={{ roleId: r.id }} submit={fill(t("Give “%s”"), r.name)} cols={3} fields={[{ name: "membershipId", label: t("Staff member"), type: "select", required: true, options: staff.map((x) => ({ value: x.m.id, label: `${x.name} · ${t(ROLE_LABEL[x.m.role])}${x.m.department ? `, ${x.m.department}` : ""}` })) }]} button="btn-secondary btn-sm" />
          </div>
        );
      })}
    </div>
  );
}
