import type { Metadata } from "next";
import { and, desc, eq, ilike, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { staffOf, studentOptions } from "@/lib/staff";
import { todayUG } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { QuickForm, RowAction } from "@/components/quick-form";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { campusesOf } from "@/lib/queries";
import { addBook, issueBook, payFine, reserveBook, returnBook } from "./actions";

export const metadata: Metadata = { title: "Library" };

export default async function Library({ searchParams }: PageProps<"/library">) {
  const ctx = await requirePage("library.manage", "portal", "hr.self");
  requireModule(ctx, "library");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const manage = ctx.perms.has("library.manage");
  // Readers see the whole catalogue (with the campus that holds it); a librarian limited to a campus manages that campus's copies.
  const limit = manage ? campusLimit(ctx.memberships, ctx.user.systemRole) : null;
  const campuses = await campusesOf(ctx.school.id);
  const multi = campuses.length > 1;
  const campusName = new Map(campuses.map((c) => [c.id, c.name]));
  const campusField = multi ? [{ name: "campusId", label: limit ? "Campus" : "Campus (blank = shared)", type: "select" as const, required: !!limit && limit.length > 1,
    options: campuses.filter((c) => inCampus(c.id, limit)).map((c) => ({ value: c.id, label: c.name })) }] : [];
  const allBooks = await db.select().from(s.books).where(and(eq(s.books.schoolId, ctx.school.id), q ? or(ilike(s.books.title, `%${q}%`), ilike(s.books.author, `%${q}%`), ilike(s.books.isbn, `%${q}%`)) : undefined)).orderBy(s.books.title).limit(200);
  const books = allBooks.filter((b) => inCampus(b.campusId, limit));
  const open = await db.select({ l: s.loans, title: s.books.title, bc: s.books.campusId, sf: s.students.firstName, sl: s.students.lastName, staff: s.users.name, suid: s.students.userId, muid: s.memberships.userId }).from(s.loans)
    .innerJoin(s.books, eq(s.books.id, s.loans.bookId)).leftJoin(s.students, eq(s.students.id, s.loans.studentId))
    .leftJoin(s.memberships, eq(s.memberships.id, s.loans.membershipId)).leftJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.loans.schoolId, ctx.school.id), isNull(s.loans.returnedOn))).orderBy(desc(s.loans.issuedOn));
  const fines = await db.select({ l: s.loans, title: s.books.title, bc: s.books.campusId, sf: s.students.firstName, staff: s.users.name }).from(s.loans).innerJoin(s.books, eq(s.books.id, s.loans.bookId))
    .leftJoin(s.students, eq(s.students.id, s.loans.studentId)).leftJoin(s.memberships, eq(s.memberships.id, s.loans.membershipId)).leftJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.loans.schoolId, ctx.school.id), eq(s.loans.finePaid, false))).then((r) => r.filter((x) => x.l.fine > 0 && inCampus(x.bc, limit)));
  const reserv = await db.select({ r: s.reservations, title: s.books.title, bc: s.books.campusId, sf: s.students.firstName, staff: s.users.name }).from(s.reservations).innerJoin(s.books, eq(s.books.id, s.reservations.bookId))
    .leftJoin(s.students, eq(s.students.id, s.reservations.studentId)).leftJoin(s.memberships, eq(s.memberships.id, s.reservations.membershipId)).leftJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.reservations.schoolId, ctx.school.id), isNull(s.reservations.fulfilledAt))).then((r) => r.filter((x) => inCampus(x.bc, limit)));
  const openHere = open.filter((x) => inCampus(x.bc, limit));
  const loaned = (bookId: string) => open.filter((x) => x.l.bookId === bookId && !x.l.returnedOn).length;
  const today = todayUG();
  const mineOnly = !manage;
  const myLoans = open.filter((x) => x.suid === ctx.user.id || x.muid === ctx.user.id);
  const [students, staff] = manage ? await Promise.all([studentOptions(ctx.school.id), staffOf(ctx.school.id)]) : [[], []];

  return (
    <div className="space-y-6">
      <div><h1 className="h1">Library</h1><p className="muted">Catalogue, loans, reservations and fines ({ctx.school.currency} {(ctx.school.settings.library?.finePerDay ?? 500).toLocaleString()} per day late).</p></div>
      {manage && (
        <div className="grid gap-4 lg:grid-cols-2">
          <QuickForm action={addBook} title="Add a book" cols={2} fields={[{ name: "title", label: "Title", required: true, wide: true }, { name: "author", label: "Author", required: true }, { name: "isbn", label: "ISBN" }, { name: "category", label: "Category" }, { name: "copies", label: "Copies", type: "number", required: true, defaultValue: 1 }, ...campusField]} />
          <QuickForm action={issueBook} title="Issue a book" cols={2} fields={[
            { name: "bookId", label: "Book", type: "select", required: true, wide: true, options: books.filter((b) => b.copies - loaned(b.id) > 0).map((b) => ({ value: b.id, label: `${b.title} (${b.copies - loaned(b.id)} on shelf)` })) },
            { name: "borrower", label: "Borrower", type: "select", required: true, wide: true, options: [...students.map((x) => ({ value: `student:${x.id}`, label: `Student · ${x.label}` })), ...staff.map((x) => ({ value: `staff:${x.id}`, label: `Staff · ${x.name}` }))] },
            { name: "days", label: "Loan days", type: "number", required: true, defaultValue: ctx.school.settings.library?.loanDays ?? 14 }]} />
        </div>
      )}
      {mineOnly && myLoans.length > 0 && <div className="card"><h2 className="mb-2 font-semibold">My loans</h2>{myLoans.map((x) => <div key={x.l.id} className="text-sm">{x.title} · due {x.l.dueOn}{x.l.dueOn < today ? <span className="ml-1 text-red-600">overdue</span> : null}</div>)}</div>}
      {manage && (
        <div className="card overflow-x-auto"><h2 className="mb-2 font-semibold">On loan</h2>
          <table className="table"><thead><tr><th>Book</th><th>Borrower</th><th>Due</th><th /></tr></thead>
            <tbody>{openHere.filter((x) => !x.l.returnedOn).map((x) => <tr key={x.l.id}><td>{x.title}</td><td>{x.sf ? `${x.sf} ${x.sl}` : x.staff}</td>
              <td className={x.l.dueOn < today ? "font-medium text-red-600" : ""}>{x.l.dueOn}</td><td><RowAction action={returnBook} hidden={{ id: x.l.id }} label="Return" /></td></tr>)}</tbody></table>
          {!openHere.some((x) => !x.l.returnedOn) && <p className="muted">Nothing on loan.</p>}</div>
      )}
      {manage && fines.length > 0 && <div className="card"><h2 className="mb-2 font-semibold">Unpaid fines</h2>
        <table className="table"><tbody>{fines.map((x) => <tr key={x.l.id}><td>{x.title}</td><td>{x.sf ?? x.staff}</td><td>{formatUGX(x.l.fine, ctx.school.currency)}</td><td><RowAction action={payFine} hidden={{ id: x.l.id }} label="Mark paid" /></td></tr>)}</tbody></table></div>}
      {manage && reserv.length > 0 && <div className="card"><h2 className="mb-2 font-semibold">Reservations</h2>{reserv.map((x) => <div key={x.r.id} className="text-sm">{x.title} · {x.sf ?? x.staff}</div>)}</div>}
      <div className="card overflow-x-auto">
        <form className="mb-3 flex gap-2"><input name="q" defaultValue={q} placeholder="Search title, author or ISBN" className="input" /><button className="btn-secondary">Search</button></form>
        <table className="table"><thead><tr><th>Title</th><th>Author</th><th>Category</th>{multi && <th>Campus</th>}<th>On shelf</th><th /></tr></thead>
          <tbody>{books.map((b) => <tr key={b.id}><td className="font-medium">{b.title}</td><td>{b.author}</td><td>{b.category ?? ""}</td>{multi && <td>{b.campusId ? campusName.get(b.campusId) : "Shared"}</td>}<td>{b.copies - loaned(b.id)} / {b.copies}</td>
            <td>{!manage && b.copies - loaned(b.id) === 0 && <RowAction action={reserveBook} hidden={{ bookId: b.id }} label="Reserve" />}</td></tr>)}</tbody></table>
        {!books.length && <p className="muted">No books found.</p>}
      </div>
    </div>
  );
}
