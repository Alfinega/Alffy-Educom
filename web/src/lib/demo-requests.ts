import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { UserError } from "./errors";
import { emailLayout, fieldsTable, sendMail, teamInbox } from "./mail";
import { demoAutoReply } from "./site-replies";

export const leadSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.email("Enter an email we can reply to").max(200).transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(30).optional(),
  school: z.string().trim().min(2, "Enter your school's name").max(150),
  role: z.string().trim().max(60).optional(),
  students: z.union([z.literal(""), z.coerce.number().int().min(1, "Enter a number of pupils").max(100000)]).optional(),
  message: z.string().trim().max(2000).optional(),
});

/** Saves a demo request from the public site, emails the team and replies to the sender. Returns the thank-you line. */
export async function handleDemoRequest(input: Record<string, unknown>, ip: string | null): Promise<string> {
  if (String(input.website ?? "")) return "Thanks. We'll be in touch."; // honeypot: bots fill every field
  const v = leadSchema.parse(input);
  // One request per email per hour is plenty.
  const recent = await db.query.leads.findFirst({ where: and(eq(s.leads.email, v.email), gt(s.leads.createdAt, new Date(Date.now() - 3600_000))) });
  if (recent) throw new UserError("We already have your request. We'll reply soon.");
  const students = typeof v.students === "number" ? v.students : null;
  await db.insert(s.leads).values({
    name: v.name, email: v.email, phone: v.phone || null, school: v.school, role: v.role || null,
    students, message: [v.message, ip ? `(from ${ip})` : ""].filter(Boolean).join(" ") || null,
  });
  await emailDemoRequest({ ...v, students, ip });
  return `Thanks, ${v.name.split(" ")[0]}. We'll email ${v.email} within two working days to set up your demo. A confirmation is on its way to your inbox.`;
}

/** Tells the team about the request and sends the sender a reply shaped by what they wrote. Mail failures never fail the form. */
async function emailDemoRequest(v: Omit<z.infer<typeof leadSchema>, "students"> & { students: number | null; ip: string | null }) {
  const reply = demoAutoReply(v);
  const team = teamInbox();
  await Promise.all([
    team
      ? sendMail({
          to: team,
          replyTo: `${v.name} <${v.email}>`,
          subject: `Demo request: ${v.school} (${v.name})`,
          text: [`New demo request from the EDUCOM site.`, "", `Name: ${v.name}`, `Email: ${v.email}`, `Phone: ${v.phone || "-"}`, `School: ${v.school}`, `Role: ${v.role || "-"}`, `Pupils: ${v.students ?? "-"}`, "", v.message || "(no message)", "", "Reply to this email to answer them directly. Also listed at /leads."].join("\n"),
          html: emailLayout(`Demo request from ${v.school}`, [
            fieldsTable([["Name", v.name], ["Email", v.email], ["Phone", v.phone], ["School", v.school], ["Role", v.role], ["Pupils", v.students], ["Message", v.message], ["IP", v.ip]]),
            "Reply to this email to answer them directly. They have already had an automatic reply.",
          ]),
        })
      : null,
    sendMail({ to: v.email, replyTo: team || undefined, subject: reply.subject, text: reply.text, html: emailLayout(reply.subject, reply.htmlLines) }),
  ]);
}
