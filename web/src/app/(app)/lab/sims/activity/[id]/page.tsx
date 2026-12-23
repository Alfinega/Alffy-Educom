import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { activityView } from "@/lib/sim-activities";
import { runSim, simOf } from "@/lib/sims";
import { todayUG } from "@/lib/queries";
import { errorMessage } from "@/lib/app-api";
import { QuickForm } from "@/components/quick-form";
import { closeSimActivity, replySimAnswer } from "../../../actions";
import { ActivityAnswer } from "./answer";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Simulation activity") };
}
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

export default async function Activity({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("learning.teach", "learning.study");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let v: Awaited<ReturnType<typeof activityView>>;
  try { v = await activityView(ctx, id); } catch (e) { return <div className="space-y-2"><Link href="/lab" className="text-sm text-stone-500">{t("← Learning lab")}</Link><p>{errorMessage(e)}</p></div>; }
  const a = v.activity, sim = simOf(a.simKey)!;
  const open = !a.closed && (!a.dueOn || todayUG() <= a.dueOn);
  const mine = v.responses[0];
  return (
    <div className="space-y-4">
      <div><Link href="/lab" className="text-sm text-stone-500">{t("← Learning lab")}</Link><h1 className="h1">{a.title}</h1>
        <p className="muted text-sm">{a.dueOn ? fill(t("Due %s"), a.dueOn) : t("No due date")}{a.closed ? t(" · Closed") : ""}</p></div>
      <section className="card"><h2 className="h2">{t("What to find out")}</h2><p className="whitespace-pre-wrap">{a.instructions}</p></section>
      {v.role === "student" ? (
        <>
          <ActivityAnswer id={a.id} sim={sim} initial={a.params} answer={mine?.answer ?? ""} open={open} />
          {mine?.feedback && <section className="card"><h2 className="h2">{t("Your teacher replied")}</h2><p className="whitespace-pre-wrap" data-testid="feedback">{mine.feedback}</p></section>}
        </>
      ) : (
        <>
          <p className="text-sm">{t("Starting settings:")}{" "}{sim.params.map((p) => `${t(p.label)} ${a.params[p.key]}${p.unit ? ` ${p.unit}` : ""}`).join(", ")}. <Link className="underline" href={`/lab/sims/${a.simKey}`}>{t("Open the simulation")}</Link></p>
          <QuickForm action={closeSimActivity} title={a.closed ? t("Reopen for answers") : t("Close to answers")} submit={a.closed ? t("Reopen") : t("Close")} hidden={{ id: a.id, closed: a.closed ? "0" : "1" }} fields={[]} />
          <section className="space-y-2">
            <h2 className="h2">{t("Answers (")}{v.responses.length})</h2>
            {!v.responses.length && <p className="muted text-sm">{t("No answers yet.")}</p>}
            {v.responses.map((r) => {
              const res = runSim(a.simKey, r.params);
              return (
                <div key={r.userId} className="card space-y-2">
                  <p className="text-sm"><strong>{r.name}</strong> <span className="muted">· {when(r.submittedAt)}{" "}{t("· ended on")}{" "}{sim.params.map((p) => `${p.label.toLowerCase()} ${r.params[p.key]}`).join(", ")}{res ? ` (${res.outputs[0].label.toLowerCase()} ${res.outputs[0].value ?? res.outputs[0].text}${res.outputs[0].unit ? ` ${res.outputs[0].unit}` : ""})` : ""}</span></p>
                  <p className="whitespace-pre-wrap">{r.answer}</p>
                  <QuickForm action={replySimAnswer} submit={r.feedback ? t("Change reply") : t("Reply")} hidden={{ id: a.id, studentId: r.userId }} fields={[{ name: "feedback", label: t("Reply to the student"), type: "textarea", defaultValue: r.feedback ?? undefined }]} />
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
