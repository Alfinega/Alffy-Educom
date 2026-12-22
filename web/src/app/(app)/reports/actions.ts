"use server";
import { z } from "zod";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { formId, readField } from "@/lib/form";
import { recordCapRefusal } from "@/lib/export-guard";
import { emailLayout, escapeHtml, mailConfigured, sendMail } from "@/lib/mail";
import { brandColour, emailPrefs } from "@/lib/school-prefs";
import { roster, streamLabel, streamsOf, termsOf, visibleStreamIds } from "@/lib/queries";
import { guardianEmails, reportCards } from "@/lib/report-pdf";
import { renderReportCards } from "@/lib/report-pdf-render";

/** Emails each learner's report card as a PDF to their guardians who have an email address (C-EDU-036). One email per learner,
    sent to that learner's guardians only. Needs grades.publish and a class the sender can see. */
export async function emailReportCards(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.publish");
    const termId = readField(fd, "term", formId);
    const streamId = readField(fd, "stream", formId);
    const confirmed = readField(fd, "confirm", z.literal("yes").optional().catch(undefined));
    if (!confirmed) throw new UserError("Tick the box to confirm that these results are final before sending them to parents.");
    const term = (await termsOf(ctx.school.id)).find((t) => t.id === termId);
    const visible = await visibleStreamIds(ctx);
    const stream = (await streamsOf(ctx.school.id)).find((x) => x.id === streamId && (!visible || visible.includes(x.id)));
    if (!term || !stream) throw new UserError("Choose a term and a class.");
    if (!mailConfigured()) throw new UserError("Email isn't set up for EDUCOM yet, so nothing was sent. Download the PDF and print it instead.");
    const learners = await roster(stream.id, term.yearId);
    const emails = await guardianEmails(learners.map((l) => l.id));
    const withEmail = learners.filter((l) => emails.get(l.id)?.length);
    if (!withEmail.length) throw new UserError("None of the learners in this class has a guardian with an email address.");
    const tooMany = await recordCapRefusal(ctx, "reports.email", withEmail.length);
    if (tooMany) throw new UserError(tooMany);
    const cards = await reportCards(ctx.school, stream, term, withEmail.map((l) => l.id));
    let sent = 0;
    let failed = 0;
    for (const c of cards) {
      const pdf = await renderReportCards(ctx.school, streamLabel(stream), term, [c]);
      const name = `${c.learner.firstName} ${c.learner.lastName}`;
      const file = `report-${name}-${term.name}-${term.year}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-") + ".pdf";
      for (const to of emails.get(c.learner.id) ?? []) {
        const r = await sendMail({
          to, ...emailPrefs(ctx.school),
          subject: `${name}'s report card, ${term.name} ${term.year}`,
          text: `Dear parent or guardian,\n\n${name}'s report card for ${term.name} ${term.year} (${streamLabel(stream)}) is attached as a PDF.\n\n${ctx.school.name}`,
          html: emailLayout(`${escapeHtml(name)}'s report card`, [
            "Dear parent or guardian,",
            `${escapeHtml(name)}'s report card for ${escapeHtml(`${term.name} ${term.year}`)} (${escapeHtml(streamLabel(stream))}) is attached as a PDF.`,
            `You can also see it any time in the parent portal.`,
            escapeHtml(ctx.school.name),
          ], `${escapeHtml(ctx.school.name)} · sent with EDUCOM`, { colour: brandColour(ctx.school.settings), name: ctx.school.name }),
          attachments: [{ filename: file, content: pdf, contentType: "application/pdf" }],
        });
        if (r.ok) sent++; else failed++;
      }
    }
    await audit(ctx, "reports.email", "stream", stream.id, { term: `${term.name} ${term.year}`, learners: cards.length, sent, failed, withoutEmail: learners.length - withEmail.length });
    const missing = learners.length - withEmail.length;
    return `Sent ${sent} email${sent === 1 ? "" : "s"} for ${cards.length} learner${cards.length === 1 ? "" : "s"}.${failed ? ` ${failed} didn't go; try again later.` : ""}${missing ? ` ${missing} learner${missing === 1 ? " has" : "s have"} no guardian email, so print theirs.` : ""}`;
  });
}
