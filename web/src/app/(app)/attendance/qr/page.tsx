import type { Metadata } from "next";
import Link from "next/link";
import { Forbidden, requirePage } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { streamsOf, streamLabel, visibleStreamIds } from "@/lib/queries";
import { openSessionsFor, sessionFrame } from "@/lib/qr-attendance";
import { StartQr } from "./start-form";
import { LiveRegister } from "./live";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("QR register") };
}

export default async function QrRegister({ searchParams }: PageProps<"/attendance/qr">) {
  const { t } = await getT();
  const ctx = await requirePage("attendance.mark");
  const sp = await searchParams;
  const [all, visible, open] = await Promise.all([streamsOf(ctx.school.id), visibleStreamIds(ctx), openSessionsFor(ctx)]);
  const streams = visible ? all.filter((x) => visible.includes(x.id)) : all;
  const label = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const id = typeof sp.id === "string" && /^[0-9a-f-]{36}$/.test(sp.id) ? sp.id : null;

  let frame: Awaited<ReturnType<typeof sessionFrame>> | null = null, problem: string | null = null;
  if (id) {
    try {
      frame = await sessionFrame(ctx, id);
    } catch (e) {
      problem = e instanceof UserError || e instanceof Forbidden ? e.message : "That register couldn't be loaded.";
    }
  }
  const live = id && frame ? <LiveRegister id={id} className={frame.className} initial={frame} />
    : problem ? <div className="card muted">{problem}</div> : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/attendance" className="text-sm text-stone-500">{t("← Attendance")}</Link>
        <h1 className="h1">{t("QR register")}</h1>
        <p className="muted">{t("Show a code on your screen or projector. Each student scans it with their own phone and is marked present, or late after the time you set.")}</p>
      </div>
      {live}
      {!id && open.length > 0 && (
        <div className="card text-sm">
          <h2 className="mb-2 font-semibold">{t("Open now")}</h2>
          <ul className="space-y-1">{open.map((o) => <li key={o.id}><Link className="underline" href={`/attendance/qr?id=${o.id}`}>{label.get(o.streamId) ?? t("A class")}</Link></li>)}</ul>
        </div>
      )}
      {!id && (streams.length ? <StartQr streams={streams.map((x) => ({ id: x.id, label: streamLabel(x) }))} defaultStream={typeof sp.stream === "string" ? sp.stream : streams[0].id} /> : <div className="card muted">{t("You don't have a class to take a register for.")}</div>)}
    </div>
  );
}
