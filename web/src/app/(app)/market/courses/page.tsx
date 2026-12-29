import type { Metadata } from "next";
import Link from "next/link";
import { requirePage, requireModule } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { AGE_LABEL, AGE_RATINGS, ratingsFor } from "@/lib/moderation-rules";
import { viewerAge } from "@/lib/moderation-queue";
import { courseList } from "@/lib/courses";
import { MODE_LABEL, type Mode } from "@/lib/course-rules";
import { createCourse } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT, getLoc } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Courses") };
}

export default async function Courses() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("market.use", "market.manage");
  requireModule(ctx, "marketplace");
  const age = await viewerAge(ctx);
  const ratings = ratingsFor(age);
  const all = await courseList(ctx, ratings);
  const mine = all.filter((c) => c.creatorId === ctx.user.id), joined = all.filter((c) => c.joined), open = all.filter((c) => c.status === "live" && c.creatorId !== ctx.user.id && !c.joined);
  const card = (c: (typeof all)[number]) => (
    <Link key={c.id} href={`/market/courses/${c.id}`} className="card block space-y-1 text-sm hover:border-brand-300" data-testid="course-card">
      <div className="flex justify-between gap-2"><b>{c.title}</b><span className="whitespace-nowrap font-semibold">{c.price ? formatUGX(c.price, ctx.school.currency) : t("Free")}</span></div>
      <p className="muted line-clamp-2">{c.description}</p>
      <p className="text-xs text-stone-500">{c.creatorName} · {c.lessons}{" "}{t("lessons ·")}{" "}{c.mode === "self_paced" ? t("self-paced") : c.mode === "drip" ? fill(t("a lesson every %s days"), c.dripDays) : fill(t("cohort from %s"), c.cohortStart?.toLocaleDateString(loc, { day: "numeric", month: "short", timeZone: "Africa/Kampala" }))}{c.status !== "live" ? ` · ${t(c.status)}` : ""}</p>
      {c.joined && c.lessons > 0 && <p className="text-xs font-medium text-brand-700">{c.completedAt ? t("Finished") : fill(t("%s of %s lessons done"), c.done, c.lessons)}</p>}
    </Link>
  );
  return (
    <div className="space-y-8">
      <div><h1 className="h1">{t("Courses")}</h1><p className="muted">{t("Lessons written by staff and adult creators in your school. Paid courses are paid once from your wallet.")}</p></div>
      {joined.length > 0 && <section className="space-y-2"><h2 className="text-lg font-semibold">{t("Courses you've joined")}</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{joined.map(card)}</div></section>}
      <section className="space-y-2"><h2 className="text-lg font-semibold">{t("Open to join")}</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{open.map(card)}</div>{!open.length && <p className="muted">{t("No courses open yet.")}</p>}</section>
      {mine.length > 0 && <section className="space-y-2"><h2 className="text-lg font-semibold">{t("Your courses")}</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{mine.map(card)}</div></section>}
      {ctx.perms.has("market.use") && (age == null || age >= 18) && (
        <ActionForm action={createCourse} resetOnSuccess className="card max-w-2xl space-y-3">
          <h2 className="font-semibold">{t("Make a course")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="label" htmlFor="title">{t("Title")}</label><input id="title" name="title" className="input" required /><FormFieldError name="title" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="description">{t("What learners get")}</label><textarea id="description" name="description" className="input min-h-20" required /></div>
            <div><label className="label" htmlFor="price">{t("Price (")}{ctx.school.currency}{t(", 0 for free)")}</label><input id="price" name="price" type="number" min={0} max={500000} step={100} defaultValue={0} className="input" /></div>
            <div><label className="label" htmlFor="ageRating">{t("Who can see it")}</label><select id="ageRating" name="ageRating" className="input">{AGE_RATINGS.filter((r) => ratings.includes(r)).map((r) => <option key={r} value={r}>{t(AGE_LABEL[r])}</option>)}</select></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="mode">{t("How lessons open")}</label><select id="mode" name="mode" className="input">{(Object.keys(MODE_LABEL) as Mode[]).map((m) => <option key={m} value={m}>{t(MODE_LABEL[m])}</option>)}</select></div>
            <div><label className="label" htmlFor="dripDays">{t("Days between lessons (drip and cohort)")}</label><input id="dripDays" name="dripDays" type="number" min={1} max={30} defaultValue={7} className="input" /></div>
            <div><label className="label" htmlFor="cohortStart">{t("Cohort start (Kampala time)")}</label><input id="cohortStart" name="cohortStart" type="datetime-local" className="input" /></div>
          </div>
          <Submit>{t("Save draft")}</Submit>
        </ActionForm>
      )}
    </div>
  );
}
