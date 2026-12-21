"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { announcementSchema } from "@/lib/validation";
import { activeYear, primaryContacts } from "@/lib/queries";
import { send, type OutMsg } from "@/lib/messaging";
import { moderate } from "@/lib/moderation";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { onAnnouncement } from "@/lib/notify-events";
import { readField } from "@/lib/form";
import { z } from "zod";

/** Who receives an announcement by SMS/email. Parents are reached through the primary fee payer contact. */
async function recipients(schoolId: string, audience: string, streamId?: string) {
  const out: { phone?: string | null; email?: string | null }[] = [];
  if (audience === "all" || audience === "staff") {
    const staff = await db.select({ phone: s.users.phone, email: s.users.email }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
      .where(and(eq(s.memberships.schoolId, schoolId), inArray(s.memberships.role, ["institution_admin", "hod", "staff"])));
    out.push(...staff);
  }
  if (audience === "all" || audience === "parents" || audience === "stream" || audience === "students") {
    const year = await activeYear(schoolId);
    const kids = !year ? [] : await db.select({ id: s.enrolments.studentId, phone: s.students.phone, email: s.students.schoolEmail }).from(s.enrolments)
      .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
      .where(and(eq(s.enrolments.schoolId, schoolId), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), ...(audience === "stream" && streamId ? [eq(s.enrolments.streamId, streamId)] : [])));
    if (audience === "students") out.push(...kids);
    else {
      const c = await primaryContacts(kids.map((k) => k.id));
      out.push(...[...c.values()].map((x) => ({ phone: x.phone, email: x.email })));
    }
  }
  // One message per distinct address.
  const phones = [...new Set(out.map((r) => r.phone).filter(Boolean) as string[])];
  const emails = [...new Set(out.map((r) => r.email).filter(Boolean) as string[])];
  return { phones, emails };
}

export async function postAnnouncement(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("announce.send");
    const v = announcementSchema.parse(Object.fromEntries(fd));
    v.title = await moderate(ctx, "announcement", v.title);
    v.body = await moderate(ctx, "announcement", v.body);
    if (v.streamId) {
      const ok = await db.query.streams.findFirst({ where: and(eq(s.streams.id, v.streamId), eq(s.streams.schoolId, ctx.school.id)) });
      if (!ok) throw new UserError("Choose a class from this school");
    }
    const channels = ["app", ...(v.sms ? ["sms"] : []), ...(v.email ? ["email"] : [])];
    const [a] = await db.insert(s.announcements).values({
      schoolId: ctx.school.id, title: v.title, body: v.body, audience: v.audience, streamId: v.streamId || null, channels, createdBy: ctx.user.id,
    }).returning();
    let note = "";
    if (v.sms || v.email) {
      const r = await recipients(ctx.school.id, v.audience, v.streamId || undefined);
      const list = r;
      const msgs: OutMsg[] = [
        ...(v.sms ? list.phones.map((to) => ({ channel: "sms" as const, to, body: `${ctx.school.name}: ${v.title}. ${v.body}`.slice(0, 480), announcementId: a.id })) : []),
        ...(v.email ? list.emails.map((to) => ({ channel: "email" as const, to, subject: `${ctx.school.name}: ${v.title}`, body: v.body, announcementId: a.id })) : []),
      ];
      try {
        const res = await send(ctx.school.id, msgs);
        note = ` ${res.sent} sent, ${res.failed} failed, ${res.credits} SMS credits used.`;
      } catch (e) {
        if (e instanceof UserError) note = ` Posted in the app only. ${e.message}`;
        else throw e;
      }
    }
    await audit(ctx, "announcement.post", "announcement", a.id, { audience: v.audience, channels });
    await onAnnouncement(ctx, { title: v.title, body: v.body, audience: v.audience, streamId: v.streamId || null });
    revalidatePath("/announcements");
    return `Announcement posted.${note}`;
  });
}

export async function topUpCredits(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const n = readField(fd, "credits", z.coerce.number("Enter a whole number of credits between 1 and 100,000").int("Enter a whole number of credits between 1 and 100,000").min(1, "Enter a whole number of credits between 1 and 100,000").max(100000, "Enter a whole number of credits between 1 and 100,000"));
    // ASSUMPTION: credit purchase isn't billed yet; an admin adds credits by hand and it is audited.
    const school = (await db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id) }))!;
    await db.update(s.schools).set({ settings: { ...school.settings, smsCredits: (school.settings.smsCredits ?? 0) + n } }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "sms.topup", "school", ctx.school.id, { credits: n });
    revalidatePath("/announcements");
    return `${n} credits added.`;
  });
}

