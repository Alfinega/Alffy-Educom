import { AddLearners, Team } from "../(app)/competitions/[id]/team";
import { CompetitionForm } from "../(app)/competitions/competition-form";
import { AskForm, ReplyForm, SessionForm } from "../(app)/questions/forms";

/* Scratch only: the new forms with made-up data, to look at them without signing in. Never merged. */
export default async function Check({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const p = (await searchParams).p;
  const stages = ["School round", "Regionals", "Finals"];
  const row = (i: number, over = {}) => ({ id: `r${i}`, name: ["Amina Nakato", "Peter Okello", "Grace Achieng"][i], className: "S4 A", category: "Senior", stage: stages[i], status: "in" as const, result: "", feeReceived: i === 0, mayRemove: true, ...over });
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4">
      {p === "form" ? <CompetitionForm currency="UGX" /> : p === "ask" ? <><AskForm start="question" feedback teachers={[{ value: "a|b", label: "Mathematics: Sample Teacher" }]} /><ReplyForm id="x" /><SessionForm id="x" day="" time="" place="" today="2026-12-29" /></> : (
        <><Team id="x" manage fee stages={stages} categories={["Junior", "Senior"]} rows={[row(0, { result: "Second place, silver medal" }), row(1, { status: "out" }), row(2)]} />
          <div className="card"><AddLearners id="x" categories={["Junior", "Senior"]} learners={["Amina Nakato", "Peter Okello", "Grace Achieng", "Musa Kato"].map((name, i) => ({ id: `s${i}`, name, taken: i < 2 }))} /></div></>
      )}
    </main>
  );
}
