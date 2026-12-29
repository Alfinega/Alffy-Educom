import type { ReactNode } from "react";

/* Task text with `code`, **bold**, lists and ``` blocks, drawn as elements so no HTML in the text ever runs (C-EDU-112). */
const inline = (text: string): ReactNode[] => text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map((p, i) =>
  p.length > 2 && p.startsWith("`") && p.endsWith("`") ? <code key={i} className="rounded bg-stone-100 px-1 font-mono text-[0.95em]">{p.slice(1, -1)}</code>
    : p.length > 4 && p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p);

export function TaskText({ text }: { text: string }) {
  return (
    <div className="space-y-3 text-sm leading-6">
      {text.split(/```(?:\w*\n)?/).map((block, i) => i % 2
        ? <pre key={i} className="overflow-x-auto rounded-lg bg-stone-100 p-3 font-mono text-[13px]" dir="ltr">{block.replace(/\n$/, "")}</pre>
        : block.split(/\n{2,}/).filter((p) => p.trim()).map((p, j) => {
          const lines = p.trim().split("\n");
          return lines.every((l) => l.startsWith("- "))
            ? <ul key={`${i}-${j}`} className="list-disc space-y-1 ps-5">{lines.map((l, k) => <li key={k}>{inline(l.slice(2))}</li>)}</ul>
            : <p key={`${i}-${j}`} className="whitespace-pre-wrap">{inline(p.trim())}</p>;
        }))}
    </div>
  );
}
