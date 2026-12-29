/* What a person is told after a file is opened (C-EDU-130): what was left out, and why a file can't be opened.
   The English lines live here once; the screens pass their translator, the API passes none. Pure. */
import { fill } from "../i18n-dict";
import { OfficeFileError } from "./package";

export type Note = { code: string; n: (string | number)[] };
type T = (en: string) => string;
const same: T = (x) => x;

export function noteText(x: Note, t: T = same): string {
  const line = ({
    pictures: t("Pictures and charts were left out (%s). EDUCOM's Office keeps words and numbers only."),
    equations: t("Equations came in as plain text (%s). Check them."),
    footnotes: t("Footnotes were left out (%s)."),
    nested_tables: t("Tables inside other tables were flattened (%s). Check them."),
    headers: t("Page headers and footers were left out."),
    speaker_notes: t("Speaker notes were left out (slides with notes: %s)."),
    split_slides: t("Long slides were split so every point fits (extra slides: %s)."),
    formulas_fixed: t("Formulas EDUCOM can't work out came in as their last results (%s)."),
    merged: t("Merged cells were separated (%s). The words are in the first cell of each."),
  } as Record<string, string>)[x.code];
  return line ? fill(line, ...x.n) : "";
}

export function problemText(e: unknown, t: T = same): string | null {
  if (!(e instanceof OfficeFileError)) return null;
  const line = ({
    too_big: t("That file is too big. EDUCOM opens files up to %s MB."),
    too_big_inside: t("That file holds too much to open safely."),
    old_or_locked: t("That file is in the old Office format or locked with a password. Open it in Office, remove any password, save it as .docx, .xlsx or .pptx, and try again."),
    damaged: t("That file is damaged or isn't a Word, Excel or PowerPoint file."),
    old_type: t("EDUCOM opens the newer Office files. Save it as .docx, .xlsx or .pptx and try again."),
    csv: t("Save the file as an Excel workbook (.xlsx) first, then open it here."),
    unknown_type: t("EDUCOM opens Word (.docx), Excel (.xlsx), PowerPoint (.pptx), text (.txt, .md) and web page (.html, .css, .js) files."),
    no_sheets: t("There's no sheet with anything in it."),
    sheet_missing: t("That workbook has no sheet called %s."),
    sheet_size: t("That sheet is too big: %s rows by %s columns. EDUCOM's spreadsheets hold up to %s rows by %s columns."),
    cell_long: t("Cell %s holds more than %s characters, which is more than EDUCOM's spreadsheets take."),
    no_slides: t("There are no slides in that file."),
    slides_many: t("That deck needs %s slides. EDUCOM decks hold up to %s."),
    doc_long: t("That document has %s characters. EDUCOM documents hold up to %s."),
    code_long: t("That file has %s characters. EDUCOM code files hold up to %s in each part."),
    too_much: t("There's too much in that file to save as one EDUCOM file. Split it and open the parts."),
  } as Record<string, string>)[e.code];
  return line ? fill(line, ...e.n) : t("That file is damaged or isn't a Word, Excel or PowerPoint file.");
}
