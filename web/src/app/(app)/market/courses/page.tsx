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

export const metadata: Metadata = { title: "Courses" };

export default async function Courses() {
  const ctx = await requirePage("market.use", "market.manage");
  requireModule(ctx, "marketplace");
  const age = await viewerAge(ctx);
  const ratings = ratingsFor(age);
  const all = await courseList(ctx, ratings);
  const mine = all.filter((c) => c.creatorId === ctx.user.id), joined = all.filter((c) => c.joined), open = all.filter((c) => c.status === "live" && c.creatorId !== ctx.user.id && !c.joined);
  const card = (c: (typeof all)[number]) => (
    <Link key={c.id} href={`/market/courses/${c.id}`} className="card block space-y-1 text-sm hover:border-brand-300" data-testid="course-card">
      <div className="flex justify-between gap-2"><b>{c.title}</b><span className="whitespace-nowrap font-semibold">{c.price ? formatUGX(c.price, ctx.school.currency) : "Free"}</span></div>
      <p className="muted line-clamp-2">{c.description}</p>
      <p className="text-xs text-stone-500">{c.creatorName} · {c.lessons} lessons · {c.mode === "self_paced" ? "self-paced" : c.mode === "drip" ? `a lesson every ${c.dripDays} days` : `cohort from ${c.cohortStart?.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Kampala" })}`}{c.status !== "live" ? ` · ${c.status}` : ""}</p>
    </Link>
  );
  return (
    <div className="space-y-8">
      <div><h1 className="h1">Courses</h1><p className="muted">Lessons written by staff and adult creators in your school. Paid courses are paid once from your wallet.</p></div>
      {joined.length > 0 && <section className="space-y-2"><h2 className="text-lg font-semibold">Courses you&apos;ve joined</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{joined.map(card)}</div></section>}
      <section className="space-y-2"><h2 className="text-lg font-semibold">Open to join</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{open.map(card)}</div>{!open.length && <p className="muted">No courses open yet.</p>}</section>
      {mine.length > 0 && <section className="space-y-2"><h2 className="text-lg font-semibold">Your courses</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{mine.map(card)}</div></section>}
      {ctx.perms.has("market.use") && (age == null || age >= 18) && (
        <ActionForm action={createCourse} resetOnSuccess className="card max-w-2xl space-y-3">
          <h2 className="font-semibold">Make a course</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" required /><FormFieldError name="title" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="description">What learners get</label><textarea id="description" name="description" className="input min-h-20" required /></div>
            <div><label className="label" htmlFor="price">Price ({ctx.school.currency}, 0 for free)</label><input id="price" name="price" type="number" min={0} max={500000} step={100} defaultValue={0} className="input" /></div>
            <div><label className="label" htmlFor="ageRating">Who can see it</label><select id="ageRating" name="ageRating" className="input">{AGE_RATINGS.filter((r) => ratings.includes(r)).map((r) => <option key={r} value={r}>{AGE_LABEL[r]}</option>)}</select></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="mode">How lessons open</label><select id="mode" name="mode" className="input">{(Object.keys(MODE_LABEL) as Mode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></div>
            <div><label className="label" htmlFor="dripDays">Days between lessons (drip and cohort)</label><input id="dripDays" name="dripDays" type="number" min={1} max={30} defaultValue={7} className="input" /></div>
            <div><label className="label" htmlFor="cohortStart">Cohort start (Kampala time)</label><input id="cohortStart" name="cohortStart" type="datetime-local" className="input" /></div>
          </div>
          <Submit>Save draft</Submit>
        </ActionForm>
      )}
    </div>
  );
}
