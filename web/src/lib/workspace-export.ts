/* Office files in ready-to-use formats (C-EDU-085). Pure; the caller has already checked the person may read the file. */
import { evaluate, toCsv } from "./sheet-eval";
import { markdownToHtml, type CodeContent, type DesignContent, type FileKind, type Slide } from "./workspace-rules";
import { designSvg } from "./design-svg";
import { sandboxDoc } from "./code-run";

const safeName = (t: string) => (t.replace(/[^A-Za-z0-9 ._-]+/g, "").trim().slice(0, 80) || "file");
const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function exportFile(kind: FileKind, title: string, content: unknown, token = "export"): { contentType: string; fileName: string; body: string } {
  const name = safeName(title), o = content as Record<string, unknown>;
  if (kind === "doc") return { contentType: "text/html", fileName: `${name}.html`, body: `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title></head><body>${markdownToHtml(String(o.markdown ?? ""))}</body></html>` };
  if (kind === "sheet") return { contentType: "text/csv", fileName: `${name}.csv`, body: toCsv(evaluate((o.cells as string[][]) ?? [])) };
  if (kind === "slides") return { contentType: "text/markdown", fileName: `${name}.md`, body: ((o.slides as Slide[]) ?? []).map((x, i) => [`## ${i + 1}. ${x.title}`, ...x.points.map((p) => `- ${p}`)].join("\n")).join("\n\n") + "\n" };
  if (kind === "design") return { contentType: "image/svg+xml", fileName: `${name}.svg`, body: designSvg(content as DesignContent) };
  return { contentType: "text/html", fileName: `${name}.html`, body: sandboxDoc(content as CodeContent, token) };
}
