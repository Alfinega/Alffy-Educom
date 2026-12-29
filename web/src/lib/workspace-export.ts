/* Office files in ready-to-use formats (C-EDU-085, C-EDU-130). Pure; the caller has already checked the person may read the file. */
import { markdownToHtml, type CodeContent, type DesignContent, type FileKind, type Slide } from "./workspace-rules";
import { officeFile, safeName } from "./office/files";
import { designSvg } from "./design-svg";
import { sandboxDoc } from "./code-run";

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The formats each kind of file can be saved in; the first is what a caller gets when it doesn't ask. */
export const FORMATS: Record<FileKind, readonly string[]> = { doc: ["html", "docx"], sheet: ["xlsx"], slides: ["md", "pptx"], design: ["svg"], code: ["html"] };
export const formatProblem = (kind: FileKind, format: string) => (FORMATS[kind].includes(format) ? null : `A ${kind} file can be exported as ${FORMATS[kind].join(" or ")}.`);

export type Exported = { contentType: string; fileName: string; /** Text formats. Empty for Word, Excel and PowerPoint files. */ body: string; bytes: Uint8Array };

export function exportFile(kind: FileKind, title: string, content: unknown, format?: string, token = "export"): Exported {
  const f = format || FORMATS[kind][0], problem = formatProblem(kind, f);
  if (problem) throw new Error(problem);
  if (f === "docx" || f === "xlsx" || f === "pptx") { const x = officeFile(kind, title, content)!; return { contentType: x.contentType, fileName: x.fileName, body: "", bytes: x.bytes }; }
  const name = safeName(title), o = content as Record<string, unknown>;
  const text = (contentType: string, ext: string, body: string) => ({ contentType, fileName: `${name}.${ext}`, body, bytes: new TextEncoder().encode(body) });
  if (kind === "doc") return text("text/html", "html", `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>table{border-collapse:collapse}th,td{border:1px solid #999;padding:4px 8px;text-align:start;vertical-align:top}</style></head><body>${markdownToHtml(String(o.markdown ?? ""))}</body></html>`);
  if (kind === "slides") return text("text/markdown", "md", ((o.slides as Slide[]) ?? []).map((x, i) => [`## ${i + 1}. ${x.title}`, ...x.points.map((p) => `- ${p}`)].join("\n")).join("\n\n") + "\n");
  if (kind === "design") return text("image/svg+xml", "svg", designSvg(content as DesignContent));
  return text("text/html", "html", sandboxDoc(content as CodeContent, token));
}
