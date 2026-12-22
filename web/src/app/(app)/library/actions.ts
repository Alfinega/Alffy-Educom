"use server";
import { campusForRecord } from "@/lib/campuses";
import { formatMoney } from "@/lib/money";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { revalidatePath } from "next/cache";
import { and, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm, requireWrite } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { bookSchema, issueSchema } from "@/lib/validation";
import { libraryFine } from "@/lib/payroll";
import { todayUG } from "@/lib/queries";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { optionalId, readField } from "@/lib/form";

export async function addBook(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("library.manage");
    const v = bookSchema.parse(Object.fromEntries(fd));
    await db.insert(s.books).values({ ...v, schoolId: ctx.school.id, campusId: await campusForRecord(ctx, readField(fd, "campusId", optionalId) ?? null) });
    revalidatePath("/library");
    return `“${v.title}” added (${v.copies} ${v.copies === 1 ? "copy" : "copies"}).`;
  });
}

async function available(bookId: string) {
  const b = (await db.query.books.findFirst({ where: eq(s.books.id, bookId) }))!;
  const [{ n }] = await db.select({ n: count() }).from(s.loans).where(and(eq(s.loans.bookId, bookId), isNull(s.loans.returnedOn)));
  return b.copies - n;
}

export async function issueBook(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("library.manage");
    const v = issueSchema.parse(Object.fromEntries(fd));
    const book = await db.query.books.findFirst({ where: and(eq(s.books.id, v.bookId), eq(s.books.schoolId, ctx.school.id)) });
    // Librarians limited to one campus lend only that campus's (or shared) copies.
    if (!book || !inCampus(book.campusId, campusLimit(ctx.memberships, ctx.user.systemRole))) throw new UserError("Book not found");
    if ((await available(book.id)) < 1) throw new UserError("No copies are on the shelf. Add a reservation instead.");
    const [type, id] = v.borrower.split(":") as ["student" | "staff", string];
    const owner = type === "student" ? await db.query.students.findFirst({ where: and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id)) }) : await db.query.memberships.findFirst({ where: and(eq(s.memberships.id, id), eq(s.memberships.schoolId, ctx.school.id)) });
    if (!owner) throw new UserError("Borrower not found");
    const today = todayUG();
    const due = new Date(`${today}T12:00:00Z`); due.setUTCDate(due.getUTCDate() + v.days);
    await db.insert(s.loans).values({ schoolId: ctx.school.id, bookId: book.id, borrowerType: type, studentId: type === "student" ? id : null, membershipId: type === "staff" ? id : null, issuedOn: today, dueOn: due.toISOString().slice(0, 10) });
    // Fulfil the borrower's own reservation, if any.
    await db.update(s.reservations).set({ fulfilledAt: new Date() }).where(and(eq(s.reservations.bookId, book.id), isNull(s.reservations.fulfilledAt), type === "student" ? eq(s.reservations.studentId, id) : eq(s.reservations.membershipId, id)));
    await audit(ctx, "library.issue", "book", book.id, { borrower: v.borrower });
    revalidatePath("/library");
    return `Issued “${book.title}”, due ${due.toISOString().slice(0, 10)}.`;
  });
}

/** A loan of this school whose book is in the librarian's campus (or shared). */
async function loanInReach(ctx: Awaited<ReturnType<typeof requirePerm>>, id: string) {
  const [row] = await db.select({ l: s.loans, bc: s.books.campusId }).from(s.loans).innerJoin(s.books, eq(s.books.id, s.loans.bookId))
    .where(and(eq(s.loans.id, id), eq(s.loans.schoolId, ctx.school.id)));
  return row && inCampus(row.bc, campusLimit(ctx.memberships, ctx.user.systemRole)) ? row.l : undefined;
}

export async function returnBook(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("library.manage");
    const id = z.uuid().parse(fd.get("id"));
    const loan = await loanInReach(ctx, id);
    if (!loan || loan.returnedOn) throw new UserError("Loan not found");
    const today = todayUG();
    const fine = libraryFine(loan.dueOn, today, ctx.school.settings.library?.finePerDay, ctx.school.settings.library?.fineCap);
    await db.update(s.loans).set({ returnedOn: today, fine }).where(eq(s.loans.id, id));
    await audit(ctx, "library.return", "book", loan.bookId, { fine });
    revalidatePath("/library");
    return fine ? `Returned late. Fine: ${formatMoney(fine, ctx.school.currency)}.` : "Returned on time.";
  });
}

export async function payFine(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("library.manage");
    const id = z.uuid().parse(fd.get("id"));
    if (!(await loanInReach(ctx, id))) throw new UserError("Loan not found");
    await db.update(s.loans).set({ finePaid: true }).where(and(eq(s.loans.id, id), eq(s.loans.schoolId, ctx.school.id)));
    await audit(ctx, "library.fine_paid", "loan", id);
    revalidatePath("/library");
    return "Fine marked paid.";
  });
}

/** Students (and staff) can reserve a book that is out; librarians see the queue. */
export async function reserveBook(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireWrite();
    const bookId = z.uuid().parse(fd.get("bookId"));
    const book = await db.query.books.findFirst({ where: and(eq(s.books.id, bookId), eq(s.books.schoolId, ctx.school.id)) });
    if (!book) throw new UserError("Book not found");
    const student = await db.query.students.findFirst({ where: and(eq(s.students.userId, ctx.user.id), eq(s.students.schoolId, ctx.school.id)) });
    const staff = ctx.memberships.find((m) => ["staff", "hod", "institution_admin"].includes(m.role));
    if (!student && !staff) throw new UserError("Only students and staff can reserve books.");
    const dup = await db.query.reservations.findFirst({ where: and(eq(s.reservations.bookId, bookId), isNull(s.reservations.fulfilledAt), student ? eq(s.reservations.studentId, student.id) : eq(s.reservations.membershipId, staff!.id)) });
    if (dup) throw new UserError("You have already reserved this book.");
    await db.insert(s.reservations).values({ schoolId: ctx.school.id, bookId, studentId: student?.id ?? null, membershipId: student ? null : staff!.id });
    revalidatePath("/library");
    return `Reserved “${book.title}”. The library will hold it for you.`;
  });
}
