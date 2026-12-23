import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { connections, myProfile, searchProfiles, type ProfileOut } from "@/lib/network";
import { answerRequest, removeLink, requestConnect, saveMyProfile } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Professional network") };
}

async function Person({ p }: { p: ProfileOut }) {
  const { t } = await getT();
  return (
    <div className="space-y-1">
      <p><span className="font-semibold">{p.name}</span>{p.openToMentor && <span className="badge ml-2">{t("Open to mentoring")}</span>}</p>
      {p.headline && <p className="text-sm">{p.headline}</p>}
      <p className="text-xs text-stone-500">{[p.schools.join(", "), p.yearsTeaching !== null ? `${p.yearsTeaching} ${p.yearsTeaching === 1 ? "year" : "years"} teaching` : ""].filter(Boolean).join(" · ")}</p>
      {p.skills.length > 0 && <p className="flex flex-wrap gap-1 text-xs">{p.skills.map((k) => <span key={k} className="badge">{k}</span>)}</p>}
      {p.about && <p className="whitespace-pre-wrap text-sm text-stone-700">{p.about}</p>}
    </div>
  );
}

const LINK_LABEL: Record<string, string> = { sent: "Request sent", received: "Asked you: answer above", connected: "Connected", declined_by_them: "Declined" };

export default async function Network({ searchParams }: { searchParams: Promise<{ q?: string; mentors?: string; page?: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("hr.self");
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 100), mentors = sp.mentors === "1", pg = Math.max(1, Number(sp.page) || 1);
  const [me, links, found] = await Promise.all([myProfile(ctx), connections(ctx), searchProfiles(ctx, { query: q, mentorsOnly: mentors, limit: 20, offset: (pg - 1) * 20 })]);
  const others = found.people.filter((p) => p.userId !== ctx.user.id);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div><h1 className="h1">{t("Professional network")}</h1>
        <p className="muted">{t("Meet teachers and school staff across EDUCOM schools: share what you teach, find a mentor, and connect. Only staff can see the network, never students or parents. Profiles show no phone numbers or email addresses.")}</p></div>

      <section className="card space-y-3" aria-labelledby="mine">
        <h2 id="mine" className="font-semibold">{t("Your profile")}{" "}{me.listed ? <span className="badge ml-1">{t("Listed")}</span> : <span className="badge ml-1">{t("Not listed")}</span>}</h2>
        <ActionForm action={saveMyProfile} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label" htmlFor="headline">{t("Headline")}</label><input id="headline" name="headline" className="input" maxLength={120} defaultValue={me.headline} placeholder={t("For example: Physics teacher and lab coordinator")} /><FormFieldError name="headline" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="skills">{t("Skills and subjects, separated by commas")}</label><input id="skills" name="skills" className="input" defaultValue={me.skills.join(", ")} placeholder={t("Physics, Lab safety, Exam setting")} /></div>
          <div><label className="label" htmlFor="yearsTeaching">{t("Years teaching")}</label><input id="yearsTeaching" name="yearsTeaching" type="number" min={0} max={60} className="input" defaultValue={me.yearsTeaching ?? ""} /><FormFieldError name="yearsTeaching" /></div>
          <div className="flex flex-col justify-end gap-1 text-sm">
            <label><input type="checkbox" name="openToMentor" defaultChecked={me.openToMentor} />{" "}{t("I'm open to mentoring")}</label>
            <label><input type="checkbox" name="listed" defaultChecked={me.listed} />{" "}{t("List my profile in the network")}</label>
          </div>
          <div className="sm:col-span-2"><label className="label" htmlFor="about">{t("About you")}</label><textarea id="about" name="about" className="input min-h-20" maxLength={1000} defaultValue={me.about} /></div>
          <div className="sm:col-span-2"><Submit>{t("Save profile")}</Submit> <span className="text-xs text-stone-500">{t("Your name and the schools where you work as staff are shown with it.")}</span></div>
        </ActionForm>
      </section>

      {links.incoming.length > 0 && (
        <section className="card space-y-3" aria-labelledby="incoming">
          <h2 id="incoming" className="font-semibold">{t("Asking to connect (")}{links.incoming.length})</h2>
          {links.incoming.map((c) => (
            <div key={c.connectionId} className="space-y-2 border-t pt-2 first:border-0 first:pt-0">
              <Person p={c.person} />{c.note && <p className="rounded bg-stone-50 p-2 text-sm">“{c.note}”</p>}
              <div className="flex gap-2"><RowAction action={answerRequest} hidden={{ connectionId: c.connectionId, accept: "1" }} label={t("Accept")} className="btn-primary btn-sm" /><RowAction action={answerRequest} hidden={{ connectionId: c.connectionId, accept: "0" }} label={t("Decline")} /></div>
            </div>
          ))}
        </section>
      )}

      <section className="card space-y-3" aria-labelledby="connected">
        <h2 id="connected" className="font-semibold">{t("Your connections (")}{links.connected.length})</h2>
        {links.connected.map((c) => <div key={c.connectionId} className="flex items-start justify-between gap-2 border-t pt-2 first:border-0 first:pt-0"><Person p={c.person} /><RowAction action={removeLink} hidden={{ connectionId: c.connectionId }} label={t("Remove")} /></div>)}
        {!links.connected.length && <p className="muted text-sm">{t("No connections yet. Find people below.")}</p>}
        {links.outgoing.length > 0 && <div className="space-y-1 border-t pt-2 text-sm"><p className="font-medium">{t("Waiting for an answer")}</p>
          {links.outgoing.map((c) => <p key={c.connectionId} className="flex items-center justify-between gap-2">{c.person.name}<RowAction action={removeLink} hidden={{ connectionId: c.connectionId }} label={t("Withdraw")} className="text-xs text-stone-500 underline" /></p>)}</div>}
      </section>

      <section className="space-y-3" aria-labelledby="find">
        <h2 id="find" className="font-semibold">{t("Find people")}</h2>
        <form className="flex flex-wrap items-center gap-2" role="search">
          <input name="q" defaultValue={q} aria-label={t("Search by name, subject or skill")} placeholder={t("Search by name, subject or skill")} className="input w-64" />
          <label className="text-sm"><input type="checkbox" name="mentors" value="1" defaultChecked={mentors} />{" "}{t("Open to mentoring")}</label>
          <button className="btn-secondary btn-sm">{t("Search")}</button>
        </form>
        {!me.listed && <p className="text-sm text-stone-600">{t("List your profile to send requests; people can see who is asking.")}</p>}
        {others.map((p) => (
          <article key={p.userId} className="card flex flex-wrap items-start justify-between gap-3" data-testid="profile">
            <Person p={p} />
            {LINK_LABEL[p.link] ? <span className="text-xs text-stone-500">{t(LINK_LABEL[p.link])}</span> : me.listed && (
              <details className="text-sm"><summary className="btn-secondary btn-sm cursor-pointer list-none">{t("Connect")}</summary>
                <ActionForm action={requestConnect} className="mt-2 flex flex-col gap-1"><input type="hidden" name="userId" value={p.userId} />
                  <input name="note" aria-label={t("Add a note")} maxLength={300} placeholder={t("Add a note (optional)")} className="input py-1 text-sm" /><Submit className="btn-primary btn-sm">{t("Send request")}</Submit></ActionForm>
              </details>
            )}
          </article>
        ))}
        {!others.length && <p className="card muted">{q || mentors ? t("Nobody matches that search yet.") : t("Nobody else has listed a profile yet.")}</p>}
        {found.total > pg * 20 && <Link className="text-brand-700 underline" href={`/network?${new URLSearchParams({ ...(q && { q }), ...(mentors && { mentors: "1" }), page: String(pg + 1) })}`}>{t("More people")}</Link>}
      </section>
    </div>
  );
}
