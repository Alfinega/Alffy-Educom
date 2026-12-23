import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { FEATURES } from "@/lib/rbac";
import { breakGlassOpen, livePenalties, SCHOOL_PENALTY } from "@/lib/safety-net-rules";
import { ActionForm, Submit } from "@/components/action-form";
import { QuickForm, RowAction } from "@/components/quick-form";
import { holdSchool, liftPenalty, makeBreakGlass, penaliseSchool, releaseAnyHold } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Safety net") };
}
const day = (d: Date | null) => d?.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) ?? "";

/** School penalty ladder, legal holds and break-glass accounts, for EDUCOM staff (C-EDU-055). */
export default async function SafetyNet() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!isSystemStaff(ctx.user.systemRole)) redirect("/dashboard");
  const [schools, pens, holds, glass] = await Promise.all([
    db.select({ id: s.schools.id, name: s.schools.name }).from(s.schools).orderBy(s.schools.name),
    db.select().from(s.schoolPenalties).orderBy(desc(s.schoolPenalties.createdAt)),
    db.select().from(s.legalHolds).where(isNull(s.legalHolds.releasedAt)).orderBy(desc(s.legalHolds.createdAt)),
    db.select({ id: s.users.id, email: s.users.email, lastLoginAt: s.users.lastLoginAt }).from(s.users).where(and(eq(s.users.breakGlass, true), isNull(s.users.deletedAt))),
  ]);
  const name = new Map(schools.map((x) => [x.id, x.name]));
  const live = livePenalties(pens);
  const studentIds = holds.filter((h) => h.scope === "student").map((h) => h.targetId);
  const studs = new Map((studentIds.length ? await db.select({ id: s.students.id, n: s.students.admissionNo }).from(s.students).where(inArray(s.students.id, studentIds)) : []).map((x) => [x.id, x.n]));
  const open = breakGlassOpen(process.env.BREAK_GLASS_UNTIL);
  return (
    <div className="space-y-6">
      <div><Link href="/platform" className="text-sm text-stone-500">{t("← Platform")}</Link><h1 className="h1">{t("Safety net")}</h1>
        <p className="muted">{t("The penalty ladder for whole schools, legal holds, and the emergency (break-glass) account. Every step is logged and the school's admins are told.")}</p></div>

      <section className="card space-y-3">
        <h2 className="h2">{t("School penalties (")}{live.length}{" "}{t("standing)")}</h2>
        {live.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p><b>{name.get(p.schoolId)}</b>{" "}{t("· level")}{" "}{p.level}, {SCHOOL_PENALTY[p.level]}{p.features.length ? ` (${p.features.map((f) => FEATURES[f]?.label ?? f).join(", ")})` : ""} · {p.reason}{p.expiresAt ? fill(t(" · until %s"), day(p.expiresAt)) : ""}</p>
            <RowAction action={liftPenalty} hidden={{ id: p.id }} label={t("Lift")} />
          </div>
        ))}
        <ActionForm action={penaliseSchool} className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="ps-school">{t("School")}</label><select id="ps-school" name="schoolId" className="input" required><option value="">{t("Choose…")}</option>{schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div><label className="label" htmlFor="ps-level">{t("Level")}</label><select id="ps-level" name="level" className="input">{Object.entries(SCHOOL_PENALTY).map(([k, v]) => <option key={k} value={k}>{k}. {v}</option>)}</select></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="ps-reason">{t("Reason (the school's admins see it)")}</label><input id="ps-reason" name="reason" className="input" required minLength={10} maxLength={500} /></div>
          <fieldset className="sm:col-span-2 text-sm"><legend className="label">{t("Features to restrict (level 2)")}</legend><div className="flex flex-wrap gap-3">{Object.entries(FEATURES).map(([k, f]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="features" value={k} /> {f.label}</label>)}</div></fieldset>
          <div><label className="label" htmlFor="ps-days">{t("Days (0 = until lifted; level 5 defaults to 30 days of export)")}</label><input id="ps-days" name="days" type="number" min={0} defaultValue={0} className="input" /></div>
          <div className="self-end"><Submit>{t("Apply")}</Submit></div>
        </ActionForm>
        <p className="muted text-xs">{t("Levels 4 and 5 need a System Master. At 4 everyone but the school's admins is signed out and kept out; at 5 the admins can only read and export.")}</p>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">{t("Legal holds (")}{holds.length})</h2>
        {holds.map((h) => (
          <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>{h.scope === "school" ? <b>{name.get(h.targetId) ?? t("School")}</b> : <>{t("Student")}{" "}{studs.get(h.targetId) ?? h.targetId.slice(0, 8)} at {name.get(h.schoolId ?? "") ?? "a school"}</>} · {h.reason}{h.caseRef ? ` (${h.caseRef})` : ""}{" "}{t("· since")}{" "}{day(h.createdAt)}</p>
            <RowAction action={releaseAnyHold} hidden={{ id: h.id }} label={t("Release")} />
          </div>
        ))}
        <ActionForm action={holdSchool} className="grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="lh-school">{t("Whole school")}</label><select id="lh-school" name="schoolId" className="input" required><option value="">{t("Choose…")}</option>{schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div><label className="label" htmlFor="lh-reason">{t("Reason")}</label><input id="lh-reason" name="reason" className="input" required minLength={10} /></div>
          <div><label className="label" htmlFor="lh-case">{t("Case reference")}</label><input id="lh-case" name="caseRef" className="input" /></div>
          <Submit>{t("Place hold")}</Submit>
        </ActionForm>
        <p className="muted text-xs">{t("School admins place holds on single students from the student's page.")}</p>
      </section>

      <section className="card space-y-3 text-sm">
        <h2 className="h2">{t("Break-glass account")}</h2>
        <p>{t("For when no System Master can get in. It can sign in only while")}{" "}<span className="font-mono">BREAK_GLASS_UNTIL</span>{" "}{t("is set in Vercel to a time within the next 24 hours, each session lasts an hour at most, and every use alerts all EDUCOM staff and the owners by email. The window is")}{" "}<b>{open ? "open now" : "closed"}</b>.</p>
        {glass.map((g) => <p key={g.id} className="font-mono text-xs">{g.email}{" "}{t("· last used")}{" "}{g.lastLoginAt ? day(g.lastLoginAt) : "never"}</p>)}
        <QuickForm action={makeBreakGlass} submit={t("Make a break-glass account")} fields={[{ name: "email", label: t("Email kept only for emergencies (owners only)") }]} />
      </section>
    </div>
  );
}
