import { exportFile } from "@/lib/workspace-export";
import { getT } from "@/lib/i18n";
import type { CodeContent } from "@/lib/workspace-rules";

/** A code file made before EDUCOM stopped making them (C-EDU-132): it can be read and downloaded, never run or changed. */
export async function OldCode({ title, code }: { title: string; code: CodeContent }) {
  const { t } = await getT();
  const parts = ([["HTML", code.html], ["CSS", code.css], ["JavaScript", code.js]] as const).filter(([name, x]) => x?.trim() && (code.lang !== "js" || name === "JavaScript"));
  const out = exportFile("code", title, code, "html", "download");
  return (
    <div className="space-y-3" data-testid="old-code">
      <p className="rounded border border-amber-300 bg-amber-50 p-2 text-sm">{t("EDUCOM no longer makes code files. You can read this one and download it, but not change it.")}</p>
      <a className="btn-secondary inline-block" download={out.fileName} href={`data:text/html;charset=utf-8;base64,${Buffer.from(out.bytes).toString("base64")}`}>{t("Download")}</a>
      {parts.map(([name, x]) => <section key={name} className="space-y-1"><h2 className="text-sm font-semibold">{name}</h2><pre dir="ltr" className="card max-h-96 overflow-auto p-3 text-start font-mono text-xs">{x}</pre></section>)}
    </div>
  );
}
