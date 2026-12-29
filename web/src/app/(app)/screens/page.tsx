import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { RowAction } from "@/components/quick-form";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { kampalaDay } from "@/lib/events";
import { getLoc, getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";
import { streamLabel, streamsOf } from "@/lib/queries";
import { BOARD_LABEL, type ScreenState } from "@/lib/screen-rules";
import { listScreens } from "@/lib/shared-screens";
import { AUDIENCE_LABEL, pollState } from "@/lib/voting";
import { revokeScreenAction, signOutDeviceAction } from "./actions";
import { AddScreen, EditScreen, NewCode } from "./form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Shared screens") };
}
const STATE: Record<ScreenState, string> = { on: "Working", ended: "Ended", revoked: "Turned off" };

/** View-only boards for classrooms and halls, opened with a code that stops on a set day (C-EDU-123). */
export default async function Screens() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("settings.manage");
  const [screens, streams, polls] = await Promise.all([listScreens(ctx), streamsOf(ctx.school.id), db.select().from(s.polls).where(eq(s.polls.schoolId, ctx.school.id)).orderBy(desc(s.polls.closesAt)).limit(40)]);
  const now = new Date();
  const lists = {
    classes: streams.map((x) => ({ id: x.id, label: streamLabel(x) })), today: kampalaDay(now),
    polls: polls.filter((p) => ["open", "scheduled"].includes(pollState(p, now)) || screens.some((x) => x.pollIds.includes(p.id))).map((p) => ({ id: p.id, label: `${p.title} · ${t(AUDIENCE_LABEL[p.audience])}` })),
  };
  const address = `${(process.env.BETTER_AUTH_URL ?? "https://educom.alfinega.com").replace(/\/$/, "")}/screen`;
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Shared screens")}</h1>
        <p className="muted">{t("Show live votes, a class timetable, announcements or events on a classroom or hall screen. A code opens it, and it stops by itself after its last day. A shared screen can't open anyone's records, marks, messages or fees, and nothing can be changed from it.")}</p></div>
      <AddScreen {...lists} address={address} />
      <section className="space-y-3"><h2 className="h2">{t("Your screens")}</h2>
        {!screens.length && <p className="card muted">{t("No shared screens yet.")}</p>}
        {screens.map((x) => (
          <article key={x.id} className="card space-y-3 text-sm" data-testid="shared-screen">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h3 className="text-base font-semibold">{x.name} <span className={`badge ${x.state === "on" ? "bg-green-100 text-green-800" : ""}`}>{t(STATE[x.state])}</span></h3>
                <p className="text-stone-600">{x.className ?? t("Whole school")} · {x.boards.map((b) => t(BOARD_LABEL[b])).join(", ")}</p>
                <p className="text-stone-500">{fill(t(x.state === "ended" ? "Ended after %s" : "Works until the end of %s"), day(x.until))} · {t("code ending")} <span className="font-mono" dir="ltr">{x.codeHint}</span></p></div>
              <div className="flex flex-wrap gap-2">
                {x.state !== "ended" && <NewCode id={x.id} address={address} />}
                {x.state !== "revoked" && <RowAction action={revokeScreenAction} hidden={{ id: x.id }} label={t("Turn off")} className="btn-secondary btn-sm text-red-700" />}
              </div>
            </div>
            {x.state === "on" && (x.devices.length ? (
              <ul className="divide-y divide-stone-100">{x.devices.map((d) => <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5"><span>{d.name} <span className="text-stone-500">{fill(t("last seen %s"), d.lastSeenAt.toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }))}</span></span>
                <RowAction action={signOutDeviceAction} hidden={{ id: x.id, deviceId: d.id }} label={t("Sign out")} /></li>)}</ul>
            ) : <p className="text-stone-500">{t("Not showing anywhere yet.")}</p>)}
            {x.state !== "revoked" && <details><summary className="cursor-pointer">{t("Change")}</summary><EditScreen v={x} {...lists} /></details>}
          </article>
        ))}
      </section>
    </div>
  );
}
