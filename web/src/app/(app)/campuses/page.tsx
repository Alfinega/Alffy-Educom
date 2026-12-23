import type { Metadata } from "next";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { campusLimit } from "@/lib/campus-rules";
import { campusesOf, departmentsOf, streamLabel, streamsOf } from "@/lib/queries";
import { ROLE_LABEL } from "@/lib/rbac";
import { QuickForm, RowAction } from "@/components/quick-form";
import { addCampus, addDepartment, makeMainCampus, removeCampus, removeDepartment, renameDepartment, setMemberCampus, setStreamCampus, updateCampus } from "./actions";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Campuses and departments") };
}

export default async function Campuses() {
  const { t } = await getT();
  const ctx = await requirePage("settings.manage", "members.manage");
  const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
  const canEdit = limit === null;
  const [campuses, departments, streams, staff] = await Promise.all([
    campusesOf(ctx.school.id),
    departmentsOf(ctx.school.id),
    streamsOf(ctx.school.id),
    db.select({ m: s.memberships, name: s.users.name }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
      .where(and(eq(s.memberships.schoolId, ctx.school.id), inArray(s.memberships.role, ["institution_admin", "hod", "staff"]))).orderBy(asc(s.users.name)),
  ]);
  const shown = (id: string | null) => limit === null || id === null || limit.includes(id);
  const opts = [{ value: "", label: "Every campus" }, ...campuses.map((c) => ({ value: c.id, label: c.name }))];
  const nameOf = new Map(campuses.map((c) => [c.id, c.name]));
  const campusPick = (name: string, value: string | null) => (
    <select name={name} defaultValue={value ?? ""} className="input w-auto py-1 text-sm">{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h1">{t("Campuses and departments")}</h1>
        <p className="muted">{t("Each class belongs to a campus. Staff tied to a campus see that campus's classes; staff with \"Every campus\" see them all. Fees can be set for one campus or all.")}</p>
        {!canEdit && <p className="muted mt-1 text-sm">{t("You work at")}{" "}{limit.map((id) => nameOf.get(id)).join(", ")}{t(". Only a school-wide admin can change campuses.")}</p>}
      </div>

      <section className="card space-y-4">
        <h2 className="h2">{t("Campuses")}</h2>
        <table className="table text-sm">
          <thead><tr><th>{t("Campus")}</th><th>{t("Code")}</th><th>{t("District")}</th><th>{t("Classes")}</th><th>{t("Staff")}</th><th /></tr></thead>
          <tbody>{campuses.filter((c) => shown(c.id)).map((c) => (
            <tr key={c.id}>
              <td className="font-medium">{c.name}{c.isMain && <span className="badge ml-2">{t("Main")}</span>}<div className="muted text-xs">{[c.address, c.phone].filter(Boolean).join(" · ")}</div></td>
              <td className="font-mono text-xs">{c.code}</td><td>{c.district ?? "–"}</td>
              <td className="tabular-nums">{streams.filter((x) => x.campusId === c.id).length}</td>
              <td className="tabular-nums">{staff.filter((x) => x.m.campusId === c.id).length}</td>
              <td className="space-x-1 text-right">{canEdit && !c.isMain && <><RowAction action={makeMainCampus} hidden={{ id: c.id }} label={t("Make main")} /><RowAction action={removeCampus} hidden={{ id: c.id }} label={t("Remove")} className="btn-secondary btn-sm text-red-600" /></>}</td>
            </tr>))}</tbody>
        </table>
        {canEdit && campuses.filter((c) => shown(c.id)).map((c) => (
          <details key={c.id} className="text-sm"><summary className="cursor-pointer">{t("Edit")}{" "}{c.name}</summary>
            <QuickForm action={updateCampus} reset={false} hidden={{ id: c.id }} cols={3} submit={t("Save campus")} fields={[
              { name: "name", label: t("Name"), required: true, defaultValue: c.name }, { name: "code", label: t("Code"), defaultValue: c.code },
              { name: "district", label: t("District"), defaultValue: c.district ?? "" }, { name: "address", label: t("Address"), defaultValue: c.address ?? "" },
              { name: "phone", label: t("Phone"), type: "tel", defaultValue: c.phone ?? "" },
            ]} /></details>))}
        {canEdit && <QuickForm action={addCampus} title={t("Add a campus")} cols={3} submit={t("Add campus")} fields={[
          { name: "name", label: t("Name"), required: true, placeholder: t("Ntinda campus") }, { name: "code", label: t("Code (blank = from the name)"), placeholder: "NTD" },
          { name: "district", label: t("District"), placeholder: t("Kampala") }, { name: "address", label: t("Address") }, { name: "phone", label: t("Phone"), type: "tel" },
        ]} />}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">{t("Classes by campus")}</h2>
        {!streams.length && <p className="muted text-sm">{t("No classes yet.")}</p>}
        <ul className="divide-y divide-stone-100 text-sm">{streams.filter((x) => shown(x.campusId)).map((x) => (
          <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>{streamLabel({ ...x, campus: null })}</span>
            {canEdit ? <form className="flex gap-2" action={async (fd) => { "use server"; await setStreamCampus({}, fd); }}>
              <input type="hidden" name="streamId" value={x.id} />{campusPick("campusId", x.campusId)}<button className="btn-secondary btn-sm">{t("Move")}</button>
            </form> : <span className="muted">{x.campusId ? nameOf.get(x.campusId) : t("Every campus")}</span>}
          </li>))}</ul>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">{t("Staff by campus")}</h2>
        <ul className="divide-y divide-stone-100 text-sm">{staff.filter((x) => shown(x.m.campusId)).map(({ m, name }) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>{name} <span className="muted text-xs">{t(ROLE_LABEL[m.role])}{m.department ? ` · ${m.department}` : ""}</span></span>
            {canEdit && ctx.perms.has("members.manage") ? <form className="flex gap-2" action={async (fd) => { "use server"; await setMemberCampus({}, fd); }}>
              <input type="hidden" name="membershipId" value={m.id} />{campusPick("campusId", m.campusId)}<button className="btn-secondary btn-sm">{t("Set")}</button>
            </form> : <span className="muted">{m.campusId ? nameOf.get(m.campusId) : t("Every campus")}</span>}
          </li>))}</ul>
      </section>

      <section className="card space-y-4">
        <h2 className="h2">{t("Departments")}</h2>
        <p className="muted text-sm">{t("Renaming a department renames it on every staff role and subject that uses it.")}</p>
        <table className="table text-sm"><thead><tr><th>{t("Department")}</th><th>{t("Kind")}</th><th>{t("Campus")}</th><th>{t("Staff")}</th><th /></tr></thead>
          <tbody>{departments.filter((d) => shown(d.campusId)).map((d) => (
            <tr key={d.id}>
              <td className="font-medium">{d.name}</td><td className="capitalize">{t(valueLabel(d.kind))}</td><td>{d.campusId ? nameOf.get(d.campusId) : t("Every campus")}</td>
              <td className="tabular-nums">{staff.filter((x) => x.m.department === d.name).length}</td>
              <td className="text-right"><RowAction action={removeDepartment} hidden={{ id: d.id }} label={t("Remove")} className="btn-secondary btn-sm text-red-600" /></td>
            </tr>))}</tbody></table>
        {departments.filter((d) => shown(d.campusId)).map((d) => (
          <details key={d.id} className="text-sm"><summary className="cursor-pointer">{t("Edit")}{" "}{d.name}</summary>
            <QuickForm action={renameDepartment} reset={false} hidden={{ id: d.id }} cols={3} submit={t("Save department")} fields={[
              { name: "name", label: t("Name"), required: true, defaultValue: d.name },
              { name: "kind", label: t("Kind"), type: "select", required: true, defaultValue: d.kind, options: [{ value: "academic", label: t("Academic") }, { value: "office", label: t("Office") }] },
              { name: "campusId", label: t("Campus"), type: "select", defaultValue: d.campusId ?? "", options: opts.slice(1) },
            ]} /></details>))}
        <QuickForm action={addDepartment} title={t("Add a department")} cols={3} submit={t("Add department")} fields={[
          { name: "name", label: t("Name"), required: true, placeholder: t("Sciences") },
          { name: "kind", label: t("Kind"), type: "select", required: true, defaultValue: "academic", options: [{ value: "academic", label: t("Academic") }, { value: "office", label: t("Office") }] },
          { name: "campusId", label: t("Campus (blank = every campus)"), type: "select", options: opts.slice(1) },
        ]} />
      </section>
    </div>
  );
}
