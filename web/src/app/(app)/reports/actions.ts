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
import { guardianEmails, reportCards, schoolForLevel } from "@/lib/report-pdf";
import { renderReportCards } from "@/lib/report-pdf-render";
import { getT, tFor } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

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
      const name = `${c.learner.firstName} ${c.learner.lastName}`;
      const file = `report-${name}-${term.name}-${term.year}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-") + ".pdf";
      const pdfs = new Map<string, Buffer>();
      for (const { email: to, lang } of emails.get(c.learner.id) ?? []) {
        const { t, dir } = await tFor(lang);
        const pdf = pdfs.get(lang) ?? await renderReportCards(schoolForLevel(ctx.school, stream.levelId), streamLabel(stream), term, [c], { t, rtl: dir === "rtl" });
        pdfs.set(lang, pdf);
        const termLabel = `${term.name} ${term.year}`;
        const r = await sendMail({
          to, ...emailPrefs(ctx.school),
          subject: fill(t("%s's report card, %s"), name, termLabel),
          text: `${t("Dear parent or guardian,")}\n\n${fill(t("%s's report card for %s (%s) is attached as a PDF."), name, termLabel, streamLabel(stream))}\n\n${ctx.school.name}`,
          html: emailLayout(fill(t("%s's report card"), escapeHtml(name)), [
            escapeHtml(t("Dear parent or guardian,")),
            fill(escapeHtml(t("%s's report card for %s (%s) is attached as a PDF.")), escapeHtml(name), escapeHtml(termLabel), escapeHtml(streamLabel(stream))),
            escapeHtml(t("You can also see it any time in the parent portal.")),
            escapeHtml(ctx.school.name),
          ], `${escapeHtml(ctx.school.name)} · ${escapeHtml(t("sent with EDUCOM"))}`, { colour: brandColour(ctx.school.settings), name: ctx.school.name, dir }),
          attachments: [{ filename: file, content: pdf, contentType: "application/pdf" }],
        });
        if (r.ok) sent++; else failed++;
      }
    }
    await audit(ctx, "reports.email", "stream", stream.id, { term: `${term.name} ${term.year}`, learners: cards.length, sent, failed, withoutEmail: learners.length - withEmail.length });
    const missing = learners.length - withEmail.length;
    const { t } = await getT();
    return [
      fill((sent === 1 ? t("Sent %s email") : t("Sent %s emails")), sent) + " " + fill((cards.length === 1 ? t("for %s learner.") : t("for %s learners.")), cards.length),
      failed ? fill(t("%s didn't go; try again later."), failed) : "",
      missing ? fill((missing === 1 ? t("%s learner has no guardian email, so print theirs.") : t("%s learners have no guardian email, so print theirs.")), missing) : "",
    ].filter(Boolean).join(" ");
  });
}
