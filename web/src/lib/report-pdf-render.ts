import PDFDocument from "pdfkit";
import { gradeFor } from "./grading";
import { descriptorFor } from "./lsc-scores";
import { attendanceLine } from "./lsc-report";
import { brandColour } from "./school-prefs";
import type { SchoolSettings } from "@/db/schema";
import type { ReportCardData } from "./report-pdf-types";

/* Draws report cards as a PDF with pdfkit's standard fonts (C-EDU-036). Kept free of database code so tests can run it. */

type School = { name: string; motto: string | null; address: string | null; phone: string | null; settings: SchoolSettings };
type Term = { name: string; year: string };

const f1 = (n: number | null | undefined) => (n == null ? "-" : n.toFixed(1));

/** Renders report cards into one PDF, each learner starting on a new page. */
export function renderReportCards(school: School, classLabel: string, term: Term, cards: ReportCardData[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `${school.name} report cards, ${term.name} ${term.year}`, Author: "EDUCOM" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const { scale, passMark } = school.settings.grading;
    const courseworkWeight = school.settings.lsc?.courseworkWeight ?? 20;
    const W = doc.page.width - 96;
    const row = (cols: { text: string; w: number; bold?: boolean; color?: string }[], size = 9) => {
      if (doc.y > doc.page.height - 80) doc.addPage();
      const y = doc.y; let x = 48; let h = 0;
      for (const c of cols) {
        doc.font(c.bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor(c.color ?? "#111111");
        const hh = doc.heightOfString(c.text || " ", { width: c.w - 6 });
        doc.text(c.text || " ", x, y, { width: c.w - 6 });
        h = Math.max(h, hh); x += c.w;
      }
      doc.y = y + h + 3; doc.x = 48;
      doc.moveTo(48, doc.y - 1).lineTo(48 + W, doc.y - 1).strokeColor("#dddddd").lineWidth(0.5).stroke();
    };
    const heading = (t: string, size = 10) => { if (doc.y > doc.page.height - 100) doc.addPage(); doc.moveDown(0.4).font("Helvetica-Bold").fontSize(size).fillColor("#111111").text(t, 48, doc.y, { width: W }); doc.moveDown(0.2); };

    cards.forEach((c, i) => {
      if (i > 0) doc.addPage();
      doc.font("Helvetica-Bold").fontSize(15).fillColor(brandColour(school.settings)).text(school.name.toUpperCase(), { align: "center" });
      if (school.motto) doc.font("Helvetica-Oblique").fontSize(9).fillColor("#555555").text(`"${school.motto}"`, { align: "center" });
      doc.font("Helvetica").fontSize(8).fillColor("#555555").text([school.address, school.phone].filter(Boolean).join(" · "), { align: "center" });
      doc.moveDown(0.4).font("Helvetica-Bold").fontSize(10).fillColor("#111111").text(`REPORT CARD · ${term.name}, ${term.year}`, { align: "center" });
      doc.moveDown(0.6);
      const l = c.learner;
      row([{ text: "Name", w: 80, bold: true }, { text: `${l.firstName} ${l.lastName}`, w: 170 }, { text: "Student no.", w: 80, bold: true }, { text: l.studentNo, w: W - 330 }]);
      row([{ text: "Class", w: 80, bold: true }, { text: classLabel, w: 170 }, { text: "House", w: 80, bold: true }, { text: l.house ?? "-", w: W - 330 }]);
      if (l.lin) row([{ text: "LIN", w: 80, bold: true }, { text: l.lin, w: W - 80 }]);
      doc.moveDown(0.5);

      if (c.marks) {
        row([{ text: "Subject", w: W * 0.4, bold: true }, { text: "Mark", w: W * 0.15, bold: true }, { text: "Grade", w: W * 0.15, bold: true }, { text: "Remark", w: W * 0.3, bold: true }]);
        for (const x of c.marks.scores) {
          const g = gradeFor(x.total, scale);
          row([{ text: `${x.subjectName}${x.category === "extra" ? " (not counted)" : ""}`, w: W * 0.4 }, { text: x.total == null ? "-" : String(x.total), w: W * 0.15, color: x.total != null && x.total < passMark ? "#b91c1c" : undefined }, { text: g?.grade ?? "-", w: W * 0.15 }, { text: g?.remark ?? "", w: W * 0.3 }]);
        }
        if (!c.marks.scores.length) row([{ text: "No published results for this term yet.", w: W }]);
        doc.moveDown(0.5);
        row([{ text: "Average", w: W / 3, bold: true }, { text: "GPA", w: W / 3, bold: true }, { text: "Position", w: W / 3, bold: true }]);
        row([{ text: c.marks.average == null ? "-" : String(c.marks.average), w: W / 3 }, { text: c.marks.gpa == null ? "-" : String(c.marks.gpa), w: W / 3 }, { text: c.marks.position ? `${c.marks.position} of ${c.marks.ranked}` : "-", w: W / 3 }]);
      } else if (c.lsc) {
        const att = attendanceLine(c.lsc.attendance);
        if (att) row([{ text: "Attendance", w: 80, bold: true }, { text: att, w: W - 80 }]);
        for (const b of c.lsc.blocks) {
          heading(`${b.name}${b.code ? ` (${b.code})` : ""}  ·  ${b.average != null ? `Term average ${f1(b.average)}, ${b.descriptor?.label}` : "Not scored this term"}`);
          row([{ text: "Topic", w: W * 0.28, bold: true }, { text: "Competency", w: W * 0.42, bold: true }, { text: "Score", w: W * 0.1, bold: true }, { text: "Descriptor", w: W * 0.2, bold: true }], 8);
          for (const t of b.topics) row([{ text: t.title, w: W * 0.28 }, { text: t.competency, w: W * 0.42 }, { text: f1(t.score), w: W * 0.1 }, { text: t.descriptor?.label ?? "-", w: W * 0.2 }], 8);
          row([{ text: "Generic skills", w: W * 0.2, bold: true }, { text: b.genericSkills ?? "-", w: W * 0.8 }], 8);
          row([{ text: "Remarks", w: W * 0.2, bold: true }, { text: `${b.remark ?? "-"}   Teacher: ${b.initials || "-"}`, w: W * 0.8 }], 8);
        }
        if (!c.lsc.blocks.length) row([{ text: "No published competency scores for this term yet.", w: W }]);
        heading("Projects");
        if (c.lsc.projects.length) for (const p of c.lsc.projects) row([{ text: `${p.title}${p.forUneb ? " (sent to UNEB)" : ""}`, w: W * 0.45 }, { text: p.subject ?? "-", w: W * 0.25 }, { text: f1(p.score), w: W * 0.1 }, { text: descriptorFor(p.score)?.label ?? "-", w: W * 0.2 }], 8);
        else row([{ text: "No project recorded this term.", w: W }], 8);
        if (c.lsc.isLastTerm && c.lsc.year.length) {
          heading("End of year summary");
          row([{ text: "Subject", w: W * 0.3, bold: true }, { text: `Coursework (${courseworkWeight}%)`, w: W * 0.18, bold: true }, { text: `End of year (${100 - courseworkWeight}%)`, w: W * 0.18, bold: true }, { text: "Level of 3", w: W * 0.14, bold: true }, { text: "Descriptor", w: W * 0.2, bold: true }], 8);
          for (const r of c.lsc.year) row([{ text: r.name, w: W * 0.3 }, { text: f1(r.coursework), w: W * 0.18 }, { text: f1(r.endOfYear), w: W * 0.18 }, { text: `${f1(r.level)}${!r.complete && r.level != null ? " (incomplete)" : ""}`, w: W * 0.14 }, { text: r.descriptor?.label ?? "-", w: W * 0.2 }], 8);
        }
        doc.moveDown(0.3).font("Helvetica").fontSize(7).fillColor("#555555").text("Key: scores are 0 to 3. Outstanding 2.5 to 3.0, Moderate 1.5 to 2.4, Basic below 1.5. Learners are not ranked on this curriculum.", 48, doc.y, { width: W });
      }
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.moveDown(2.5);
      const y = doc.y;
      doc.moveTo(48, y).lineTo(48 + W / 2 - 20, y).strokeColor("#999999").stroke();
      doc.moveTo(48 + W / 2 + 20, y).lineTo(48 + W, y).stroke();
      doc.font("Helvetica").fontSize(8).fillColor("#555555").text("Class teacher", 48, y + 3).text("Head teacher", 48 + W / 2 + 20, y + 3);
    });
    if (!cards.length) doc.font("Helvetica").fontSize(11).text("No learners to show.");
    doc.end();
  });
}

