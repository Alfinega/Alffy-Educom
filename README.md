# EDUCOM: School Core (Release 1, first slice)

School management for Ugandan schools first: admissions, the six-step enrolment wizard, grading and report cards,
promotion rules, fees through an escrow ledger (UGX, MTN MoMo and Airtel Money), school settings, and roles.

Stack: **Next.js 16 (App Router, server actions) · PostgreSQL · Drizzle ORM · Zod · Babylon.js** · Tailwind CSS.

## Batch 1: daily school life (added 2026-12-12)
- **Attendance** (`/attendance`): register per class and day with Present / Late / Absent / Excused, "mark all present", school-wide daily counts, term attendance % per student. Staff only see the classes they teach. A child newly marked absent today triggers an SMS to the primary fee payer.
- **Timetable** (`/timetable`): grid per class or "my lessons" for teachers. Adding a lesson is blocked if the class, the teacher or the room is already busy in that period. "Auto-fill this class" schedules a class from its teaching assignments with no clashes.
- **Announcements** (`/announcements`): post to the whole school, staff, parents, students or one class, optionally by SMS and email. SMS credits are tracked and a delivery report lists every message.
- **Portal** (`/portal`): parents and students see attendance, today's lessons, latest announcements, fees and report cards. Demo student login: `student@demo.educom.test`.
- Assumptions: no SMS/email provider is connected yet (sandbox adapter records and marks messages sent); lessons per week for auto-fill are core 5, elective 4, extra 2; the school day is 8 × 40 minutes from 08:00 (configurable in settings JSON).

## Batch 2: admin modules (added 2026-12-12)
- **HR and leave** (`/hr`): staff profiles (job title, salary, allowances, deductions, bank or mobile money), staff attendance, leave requests checked against working days, overlaps and the yearly allowance. Leave goes HOD then admin; nobody decides their own.
- **Payroll** (`/payroll`): monthly run with PAYE, NSSF and unpaid-leave deductions, then finance approval and a separate final approver, then "paid". Payslips per staff member and a CSV export for bank or mobile money.
- **Transport** (`/transport`): vehicles, routes with stops and a term fee (added to the next invoice), student assignment, ride log.
- **Hostel** (`/hostel`): hostels, rooms, bed allocation, check in/out, incident log.
- **Library** (`/library`): catalogue, issue and return, overdue fines, reservations; students see their own loans.
- **Inventory** (`/inventory`): suppliers, items, stock in/out by department, low-stock warning, issue blocked beyond stock.
- **Alumni** (`/alumni`): graduates are added automatically at promotion; contact details and transcript requests.
- Assumptions: PAYE uses the July 2026 bands (nil to 335,000; 20% to 410,000; 25% to 485,000; 30% above; extra 10% above 10m) and NSSF 5% employee / 10% employer, to confirm with URA and NSSF; library fine 500 a day capped at 20,000 (in settings); working days exclude weekends but not public holidays.

## Run it

```bash
cp .env.example .env.local        # set DATABASE_URL and PAYMENTS_WEBHOOK_SECRET
npm install
npm run db:migrate                # applies drizzle/*.sql
npm run db:seed                   # demo school "Mutundwe Hill School (demo)"
npm run dev                       # http://localhost:3000
```

Demo accounts (password `Educom-demo-2026`, or set `SEED_PASSWORD` before seeding):

| Email | Role |
|---|---|
| admin@demo.educom.test | Institution Admin |
| bursar@demo.educom.test | HOD, Finance (bursar) |
| hod.sciences@demo.educom.test | HOD, Sciences |
| teacher@demo.educom.test | Staff, teaches English to S4 A |
| parent@demo.educom.test | Parent of Esther Nakato (S4 A) |
| sysadmin@educom.test | System Admin (platform) |

Checks: `npm test` (grading, promotion, working-day and phone rules), `npm run typecheck`, `npm run lint`, `npm run build`.

## What's in this slice

| Area | Where | Notes |
|---|---|---|
| Sign-in, one login for many schools | `src/lib/auth.ts`, `src/app/login` | Server sessions (hashed token in Postgres, httpOnly cookie), scrypt passwords, school switcher (decision 22). |
| Roles and permissions | `src/lib/rbac.ts`, `src/lib/scope.ts` | Institution Admin, HOD, Staff, Student, Parent, plus System roles. Context rules: staff see only the classes they teach, HODs grade their department, parents see only linked children, past years are read-only (decision 13). Every server action checks permission again. |
| Admissions | `src/app/(app)/admissions` | Pipeline Applied → Under review / Docs missing → Interview → Payment pending → Enrolled, dashboard counts, five-part application form. |
| Enrolment wizard | `src/app/(app)/students/new` | Six steps with client and server Zod validation, several guardians with one primary fee payer, DPPA 2019 consent step, DRAFT → CONSENT_GIVEN → ACTIVE, generated student and admission numbers, stream capacity check. |
| Student record | `src/app/(app)/students/[id]` | Tabs: Bio & Admission, Family, Academics, Medical, Logistics & Finance, Docs & Compliance. |
| Grading hub | `src/app/(app)/grading` | Coursework/exam weighting, grade bands, pass mark, draft → submitted → published, lock after submit, HOD/admin approval or auto-publish, post-publish corrections by HOD+ with reason and history (decision 11). |
| Report cards | `src/app/(app)/reports` | Class results with GPA and competition ranking, printable report card (print to PDF). |
| Promotion | `src/app/(app)/promotion`, `src/lib/promotion.ts` | Min average, max failed subjects, core must pass, distinction, manual overrides, graduation at final level, run log. |
| Fees and escrow | `src/app/(app)/fees`, `src/lib/fees.ts` | Fee items per term/class/day-boarding, invoice generation with bursary discounts, MoMo/Airtel/cash/bank payments, receipts, double-entry ledger (balances always calculated), settlement the next working day after clearing (decision 14), signed provider callback at `POST /api/payments/callback`. |
| Settings | `src/app/(app)/settings` | School profile, grading and promotion rules, grade scale, houses, academic years, people and roles. |
| Parent portal | `src/app/(app)/portal` | Children, fee balance, report cards. |
| Campus 3D | `src/app/(app)/campus` | Babylon.js scene: one block per school stage, rooms filled by enrolment against capacity. |
| Audit log | `src/app/(app)/audit` | Every change is logged. |

## Assumptions to confirm

- **Escrow licensing (decision 14, open):** money flows are modelled as EDUCOM escrow → school. The mobile money adapter (`src/lib/providers.ts`) is a sandbox until the route (Bank of Uganda PSP licence or a licensed partner's collection account) is chosen.
- **Uganda stages:** Nursery, P1–P7, S1–S4, S5–S6 are the defaults. Grade bands are placeholders for each school to edit; confirm against UNEB and the new lower-secondary curriculum.
- **One database for now:** tenancy is by `school_id` on every table. Decision 21 (central DB plus per-school DBs, data in the school's country) needs a split of the school tables into regional databases later; queries already go through the school context.
- **Public holidays** are not yet excluded from the settlement working-day count.
- Plan prices (decision 2), archive retention (24) and chat safeguarding access (18) don't affect this slice.

## Not yet in this slice

MFA, custom role editor, bulk Excel/CSV import, file uploads, SMS/email notifications (publish and correction events are already
logged as `notify.*` audit entries for the notifications module to pick up), kill switches and the content filter.
