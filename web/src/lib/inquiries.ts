import "server-only";
import { fill } from "./i18n-dict";
import { getT } from "./i18n";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { UserError } from "./errors";
import { emailLayout, escapeHtml, fieldsTable, sendMail, teamInbox } from "./mail";
import { INQUIRY_TOPICS, inquiryAutoReply } from "./site-replies";

export const inquirySchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.email("Enter an email we can reply to").max(200).transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(30).optional(),
  organisation: z.string().trim().max(150).optional(),
  topic: z.string().refine((t) => t in INQUIRY_TOPICS, "Choose what your message is about"),
  message: z.string().trim().min(10, "Tell us a little more (at least a sentence)").max(4000),
});

/** Saves a question from the public contact form, emails the team and replies to the sender. Returns the thank-you line. */
export async function handleInquiry(input: Record<string, unknown>, ip: string | null): Promise<string> {
  if (String(input.website ?? "")) return "Thanks. We'll be in touch."; // honeypot
  const v = inquirySchema.parse(input);
  // Three messages per email per hour stops floods without blocking a follow-up.
  const recent = await db.$count(s.inquiries, and(eq(s.inquiries.email, v.email), gt(s.inquiries.createdAt, new Date(Date.now() - 3600_000))));
  if (recent >= 3) throw new UserError("We already have your messages. We'll reply soon.");
  await db.insert(s.inquiries).values({ name: v.name, email: v.email, phone: v.phone || null, organisation: v.organisation || null, topic: v.topic, message: v.message, ip });

  const { t, dir } = await getT();
  const reply = inquiryAutoReply(v, t);
  const team = teamInbox();
  await Promise.all([
    team
      ? sendMail({
          to: team,
          replyTo: `${v.name} <${v.email}>`,
          subject: `${v.topic}: ${v.organisation || v.name}`,
          text: [`New message from the EDUCOM contact form.`, "", `Topic: ${v.topic}`, `Name: ${v.name}`, `Email: ${v.email}`, `Phone: ${v.phone || "-"}`, `Organisation: ${v.organisation || "-"}`, "", v.message, "", "Reply to this email to answer them directly. Also listed at /leads."].join("\n"),
          html: emailLayout(`${v.topic} from ${v.name}`, [
            fieldsTable([["Topic", v.topic], ["Name", v.name], ["Email", v.email], ["Phone", v.phone], ["Organisation", v.organisation], ["Message", v.message], ["IP", ip]]),
            "Reply to this email to answer them directly. They have already had an automatic reply.",
          ]),
        })
      : null,
    sendMail({ to: v.email, replyTo: team || undefined, subject: reply.subject, text: reply.text, html: emailLayout(escapeHtml(reply.subject), reply.htmlLines, undefined, { dir }) }),
  ]);
  return fill(t("Thanks, %s. Your message is with our team, and a confirmation is on its way to %s."), v.name.split(" ")[0], v.email);
}
