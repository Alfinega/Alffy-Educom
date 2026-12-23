import PDFDocument from "pdfkit";
import { lscLabel } from "./i18n-format";
import { gradeFor } from "./grading";
import { descriptorFor } from "./lsc-scores";
import { attendanceLine } from "./lsc-report";
import { brandColour } from "./school-prefs";
import type { SchoolSettings } from "@/db/schema";
import type { ReportCardData } from "./report-pdf-types";
import { fill } from "./i18n-dict";
import { pdfText } from "./pdf-text";

/* Draws report cards as a PDF (C-EDU-036), in the downloader's language (C-EDU-103; Arabic right to left, see pdf-text.ts).
   Kept free of database code so tests can run it. */

type School = { name: string; motto: string | null; address: string | null; phone: string | null; settings: SchoolSettings };
type Term = { name: string; year: string };

const f1 = (n: number | null | undefined) => (n == null ? "-" : n.toFixed(1));

/** Renders report cards into one PDF, each learner starting on a new page. */
export function renderReportCards(school: School, classLabel: string, term: Term, cards: ReportCardData[], lang: { t?: (en: string) => string; rtl?: boolean } = {}): Promise<Buffer> {
  const t = lang.t ?? ((en: string) => en);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `${school.name} ${fill(t("report cards, %s"), `${term.name} ${term.year}`)}`, Author: "EDUCOM" } });
    const P = pdfText(doc, !!lang.rtl);
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const { scale, passMark } = school.settings.grading;
    const courseworkWeight = school.settings.lsc?.courseworkWeight ?? 20;
    const W = doc.page.width - 96;
    const row = (cols: { text: string; w: number; bold?: boolean; color?: string }[], size = 9) => {
      if (doc.y > doc.page.height - 80) doc.addPage();
      const y = doc.y; let x = P.rtl ? 48 + W : 48; let h = 0;
      for (const c of cols) {
        P.font(c.bold ? "bold" : "regular", size, c.color ?? "#111111");
        const hh = P.height(c.text, c.w - 6);
        if (P.rtl) { x -= c.w; P.at(c.text, x + 6, y, c.w - 6); } else { P.at(c.text, x, y, c.w - 6); x += c.w; }
        h = Math.max(h, hh);
      }
      doc.y = y + h + 3; doc.x = 48;
      doc.moveTo(48, doc.y - 1).lineTo(48 + W, doc.y - 1).strokeColor("#dddddd").lineWidth(0.5).stroke();
    };
    const heading = (text: string, size = 10) => { if (doc.y > doc.page.height - 100) doc.addPage(); doc.moveDown(0.4); P.font("bold", size, "#111111"); P.flow(text, 48, W); doc.moveDown(0.2); };
    const centre = (text: string, face: "regular" | "bold" | "italic", size: number, color: string) => { P.font(face, size, color); P.flow(text, 48, W, "center"); };

    cards.forEach((c, i) => {
      if (i > 0) doc.addPage();
      centre(school.name.toUpperCase(), "bold", 15, brandColour(school.settings));
      if (school.motto) centre(`"${school.motto}"`, "italic", 9, "#555555");
      centre([school.address, school.phone].filter(Boolean).join(" · "), "regular", 8, "#555555");
      doc.moveDown(0.4);
      centre(fill(t("REPORT CARD · %s"), `${term.name}, ${term.year}`), "bold", 10, "#111111");
      doc.moveDown(0.6);
      const l = c.learner;
      row([{ text: t("Name"), w: 80, bold: true }, { text: `${l.firstName} ${l.lastName}`, w: 170 }, { text: t("Student no."), w: 80, bold: true }, { text: l.studentNo, w: W - 330 }]);
      row([{ text: t("Class"), w: 80, bold: true }, { text: classLabel, w: 170 }, { text: t("House"), w: 80, bold: true }, { text: l.house ?? "-", w: W - 330 }]);
      if (l.lin) row([{ text: t("LIN"), w: 80, bold: true }, { text: l.lin, w: W - 80 }]);
      doc.moveDown(0.5);

      if (c.marks) {
        row([{ text: t("Subject"), w: W * 0.4, bold: true }, { text: t("Mark"), w: W * 0.15, bold: true }, { text: t("Grade"), w: W * 0.15, bold: true }, { text: t("Remark"), w: W * 0.3, bold: true }]);
        for (const x of c.marks.scores) {
          const g = gradeFor(x.total, scale);
          row([{ text: `${x.subjectName}${x.category === "extra" ? ` ${t("(not counted)")}` : ""}`, w: W * 0.4 }, { text: x.total == null ? "-" : String(x.total), w: W * 0.15, color: x.total != null && x.total < passMark ? "#b91c1c" : undefined }, { text: g?.grade ?? "-", w: W * 0.15 }, { text: g?.remark ? t(g.remark) : "", w: W * 0.3 }]);
        }
        if (!c.marks.scores.length) row([{ text: t("No published results for this term yet."), w: W }]);
        doc.moveDown(0.5);
        row([{ text: t("Average"), w: W / 3, bold: true }, { text: t("GPA"), w: W / 3, bold: true }, { text: t("Position"), w: W / 3, bold: true }]);
        row([{ text: c.marks.average == null ? "-" : String(c.marks.average), w: W / 3 }, { text: c.marks.gpa == null ? "-" : String(c.marks.gpa), w: W / 3 }, { text: c.marks.position ? fill(t("%s of %s"), c.marks.position, c.marks.ranked) : "-", w: W / 3 }]);
      } else if (c.lsc) {
        const att = attendanceLine(c.lsc.attendance, t);
        if (att) row([{ text: t("Attendance"), w: 80, bold: true }, { text: att, w: W - 80 }]);
        for (const b of c.lsc.blocks) {
          heading(`${b.name}${b.code ? ` (${b.code})` : ""}  ·  ${b.average != null ? fill(t("Term average %s · %s"), f1(b.average), lscLabel(t, b.descriptor?.label)) : t("Not scored this term")}`);
          row([{ text: t("Topic"), w: W * 0.28, bold: true }, { text: t("Competency"), w: W * 0.42, bold: true }, { text: t("Score"), w: W * 0.1, bold: true }, { text: t("Descriptor"), w: W * 0.2, bold: true }], 8);
          for (const tp of b.topics) row([{ text: tp.title, w: W * 0.28 }, { text: tp.competency, w: W * 0.42 }, { text: f1(tp.score), w: W * 0.1 }, { text: tp.descriptor ? lscLabel(t, tp.descriptor.label) : "-", w: W * 0.2 }], 8);
          row([{ text: t("Generic skills"), w: W * 0.2, bold: true }, { text: b.genericSkills ?? "-", w: W * 0.8 }], 8);
          row([{ text: t("Remarks"), w: W * 0.2, bold: true }, { text: `${b.remark ?? "-"}${P.gap}${fill(t("Teacher: %s"), b.initials || "-")}`, w: W * 0.8 }], 8);
        }
        if (!c.lsc.blocks.length) row([{ text: t("No published competency scores for this term yet."), w: W }]);
        heading(t("Projects"));
        if (c.lsc.projects.length) for (const p of c.lsc.projects) row([{ text: `${p.title}${p.forUneb ? ` ${t("(sent to UNEB)")}` : ""}`, w: W * 0.45 }, { text: p.subject ?? "-", w: W * 0.25 }, { text: f1(p.score), w: W * 0.1 }, { text: descriptorFor(p.score) ? lscLabel(t, descriptorFor(p.score)!.label) : "-", w: W * 0.2 }], 8);
        else row([{ text: t("No project recorded this term."), w: W }], 8);
        if (c.lsc.isLastTerm && c.lsc.year.length) {
          heading(t("End of year summary"));
          row([{ text: t("Subject"), w: W * 0.3, bold: true }, { text: `${t("Coursework (")}${courseworkWeight}%)`, w: W * 0.18, bold: true }, { text: `${t("End of year (")}${100 - courseworkWeight}%)`, w: W * 0.18, bold: true }, { text: t("Level out of 3"), w: W * 0.14, bold: true }, { text: t("Descriptor"), w: W * 0.2, bold: true }], 8);
          for (const r of c.lsc.year) row([{ text: r.name, w: W * 0.3 }, { text: f1(r.coursework), w: W * 0.18 }, { text: f1(r.endOfYear), w: W * 0.18 }, { text: `${f1(r.level)}${!r.complete && r.level != null ? ` ${t("(incomplete)")}` : ""}`, w: W * 0.14 }, { text: r.descriptor ? lscLabel(t, r.descriptor.label) : "-", w: W * 0.2 }], 8);
        }
        doc.moveDown(0.3); P.font("regular", 7, "#555555");
        P.flow(t("Key: scores are 0 to 3. Outstanding 2.5 to 3.0, Moderate 1.5 to 2.4, Basic below 1.5. Learners are not ranked on this curriculum."), 48, W);
      }
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.moveDown(2.5);
      const y = doc.y;
      doc.moveTo(48, y).lineTo(48 + W / 2 - 20, y).strokeColor("#999999").stroke();
      doc.moveTo(48 + W / 2 + 20, y).lineTo(48 + W, y).stroke();
      P.font("regular", 8, "#555555");
      P.at(P.rtl ? t("Head teacher") : t("Class teacher"), 48, y + 3, W / 2 - 20);
      P.at(P.rtl ? t("Class teacher") : t("Head teacher"), 48 + W / 2 + 20, y + 3, W / 2 - 20);
    });
    if (!cards.length) { P.font("regular", 11, "#111111"); P.flow(t("No learners to show."), 48, W); }
    doc.end();
  });
}

