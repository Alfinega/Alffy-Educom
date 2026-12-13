"use server";
import { headers } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";

const leadSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.email("Enter an email we can reply to").max(200).transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(30).optional(),
  school: z.string().trim().min(2, "Enter your school's name").max(150),
  role: z.string().trim().max(60).optional(),
  students: z.union([z.literal(""), z.coerce.number().int().min(1, "Enter a number of pupils").max(100000)]).optional(),
  message: z.string().trim().max(2000).optional(),
});

export async function requestDemo(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    if (String(fd.get("website") ?? "")) return "Thanks. We'll be in touch."; // honeypot: bots fill every field
    const v = leadSchema.parse(Object.fromEntries(fd));
    // One request per email per hour is plenty.
    const recent = await db.query.leads.findFirst({ where: and(eq(s.leads.email, v.email), gt(s.leads.createdAt, new Date(Date.now() - 3600_000))) });
    if (recent) throw new UserError("We already have your request. We'll reply soon.");
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    await db.insert(s.leads).values({
      name: v.name, email: v.email, phone: v.phone || null, school: v.school, role: v.role || null,
      students: typeof v.students === "number" ? v.students : null, message: [v.message, ip ? `(from ${ip})` : ""].filter(Boolean).join(" ") || null,
    });
    return `Thanks, ${v.name.split(" ")[0]}. We'll email ${v.email} within two working days to set up your demo.`;
  });
}
