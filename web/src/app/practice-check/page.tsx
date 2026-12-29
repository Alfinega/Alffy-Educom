import { STARTERS } from "@/lib/practice-starters";
import { openCases } from "@/lib/practice-rules";
import { TaskText } from "@/components/task-text";
import { Workspace } from "../(app)/lab/practice/[key]/workspace";

/** Scratch page for one browser check of C-EDU-112. Never merged. No sign-in, no database, no private data. */
export default async function Check({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const slug = (await searchParams).c ?? "boda-fare";
  const c = STARTERS.find((x) => x.slug === slug) ?? STARTERS[0];
  return <main className="mx-auto max-w-5xl space-y-4 p-4"><h1 className="h1">{c.title}</h1><div className="grid items-start gap-4 lg:grid-cols-[2fr_3fr]"><section className="card"><TaskText text={c.prompt} /></section>
    <Workspace id={c.slug} language={c.language} functionName={c.functionName} startCode={c.starterCode} resetCode={c.starterCode} cases={openCases(c.cases)} explanation={null} /></div></main>;
}
