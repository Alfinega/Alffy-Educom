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

## Batch 3: safety and control (added 2026-12-12)
- **Sign-in security:** 5 wrong passwords in 15 minutes lock the account for 15 minutes. All sign-in runs on [Better Auth](https://better-auth.com) (spec update 13 Dec 2026). Two-step sign-in with any authenticator app (TOTP), with 10 one-time backup codes, via the Better Auth two-factor plugin; secrets are encrypted with `BETTER_AUTH_SECRET`. 5 wrong codes lock two-step sign-in for 15 minutes. System Admins always need it; a school can require it for admins, HODs or all staff, and an admin can require it for one person. Up to 5 devices at once (a school can set fewer). **My account** (`/account`) shows every device signed in and can sign them out.
- **Users** (`/users`): reset password (temporary one shown once, forced change at next sign-in), sign out everywhere, unlock, require or reset two-step, change email, make someone a safeguarding lead. New people get an auto-generated temporary password.
- **Strikes** (kill switch level 4): 1 warning, 2 restrict features for up to 30 days, 3 suspend read-only (a child's parent is told by SMS), 4 lock, 5 terminate (System Admin only). Nobody can act on someone at their own level or above; HODs can give strikes 1 and 2 to staff in their own department and to students.
- **Safety controls** (`/switches`, kill switch levels 2–3): switch a feature off for the school (payments, SMS, email, announcements, grading, admissions, portal, payroll, library) with a reason everyone sees. EDUCOM staff can also switch a feature off for all schools or freeze a school read-only; only they can undo that. Security policy (two-step for roles, device limit, stricter filter) lives here too.
- **Safeguarding** (`/safeguarding`): any teacher can flag a student (Child Safety Override); students and parents can "Report a concern" from the portal. The admin and safeguarding leads are alerted at once by email (and SMS if urgent), with no details in the message. Only they can open a case; each look is logged. Cases need an outcome to close.
- **Content filter** (text layer): announcements go through it now, and chat, feed and marketplace will in batch 5. Swearing is hidden (or blocked if the school chooses), sexual content, hate, threats, bullying and grooming wording are blocked, phone numbers and emails are hidden in children's messages, and grooming or a child's mention of self-harm opens a safeguarding case. A school can add words but never loosen it.
- **Custom roles** (`/roles`): build roles from permissions in the spec's 7 groups and give them to staff. Managing users, roles, settings and safety stays with the Institution Admin.
- Assumptions: no CAPTCHA provider, so failed sign-ins lock instead; safeguarding access is admin + named leads (decision 18 still open); Uganda Child Helpline 116 and police 999 are shown to children. Payment callbacks still record money that already moved while payments are switched off; only new collections stop.
- Not built here: image abuse detection and malware scanning (needs a provider such as PhotoDNA; uploads in batch 4 must wait for it), AI moderation, impossible-travel and new-device checks.
- Support sign-in (impersonation, decision 18) at /impersonation: System Admin/Master only, a second approver (one of the two a System Master), written reason, 5–60 minutes, one use, red banner, passwords/2FA/sessions/email/API keys locked, every action logged with `impersonatedBy`, user told afterwards (email + My account) unless a legal hold or child-safety case is recorded. ASSUMPTIONS: 60-minute cap, requests lapse after 24 hours, EDUCOM staff accounts can't be signed in as. The audit log is the app's own table, not yet the external tamper-proof log the spec asks for.

## Batch 4: learning (added 2026-12-12)
- **Assignments** (`/assignments`): teachers set homework for the classes and subjects they teach, with a due time (Kampala time), a mark out of N and whether late work is accepted. Students type their answers; teachers mark with feedback. Titles, instructions and answers go through the content filter.
- **E-exams** (`/exams`): multiple-choice (auto-marked) and short-answer (teacher-marked) questions. Each student gets the same question order on every reload, shuffled per student. Answers save every 30 seconds, after each change and on reconnect, and are also kept on the device. The countdown uses the server's clock; when time runs out the exam submits itself. A student whose connection dropped gets a 10-minute grace period to send what their device kept. Teachers can give extra time with a reason (logged). Leaving the exam tab is counted for the teacher and never ends the exam. Once submitted, answers are locked by a database trigger. Results are released after the window closes and every short answer is marked. Correct answers never reach the student's browser before release.
- **Bulk import** (`/import`): students with their guardian, or staff, from a CSV saved out of Excel (template provided, up to 1,000 rows, dates as 2011-03-14 or 14/03/2011, Ugandan mobile numbers). Every row is checked first and problems are listed by line; then all rows go in together or none do. Student imports need the admin to confirm the school holds signed consent; media and cross-border consents stay off. Staff get temporary passwords, shown once.
- **File uploads are held** (the person's decision, 2026-12-12) until an abuse-image scanner is connected. Students type their answers instead.
- Assumptions: exams are online-only and supervised in person (no webcam proctoring); the grace period is 10 minutes; class capacity is enforced on import.

## Batch 5: platform (added 2026-12-12)
- **Wallets** (`/wallet`): every person has one. The balance is always worked out from an append-only, double-entry ledger; the database refuses edits, deletions and any transaction that doesn't balance. Top up by MTN or Airtel mobile money (sandbox adapter, cleared by the signed provider callback) or cash at the bursar, who confirms it. Parents see their children's wallets and set a daily limit, an "ask me above" amount, permission to sell, and freeze. Children under 13 can't spend or sell themselves. The bursar can freeze any wallet with a reason.
- **Marketplace** (`/market`): buy and sell inside the school. Payment comes from the wallet and is held in escrow: PENDING → AUTHORISED → CAPTURED → DELIVERY_CONFIRMED → SETTLED, with DISPUTED, refund, cancel and void paths, and every step logged. The seller marks hand-over; the buyer confirms, or it confirms itself 48 hours later. Disputes freeze the money; the seller has 48 hours to answer or the buyer wins; the school admin decides. Students 13 to 17 can sell only with a parent's permission and every listing they post is checked first; contact details are hidden.
- **Chat** (`/chat`): one-to-one chats and class groups, limited by role: admins reach everyone, staff reach staff, teachers reach the students they teach and those students' parents, students reach classmates. Parents never message other families. Messages are encrypted at rest with their own key and go through the content filter. They are **not end-to-end encrypted**; safeguarding leads can review chats involving students, and each look is logged. New messages appear within 5 seconds.
- **Community feed** (`/feed`): posts, comments and likes for the whole school, through the content filter (contact details always hidden, since children read it). Three reports hide a post until the school reviews it; moderators hide or restore.
- Wallets, marketplace, chat and feed can each be switched off from Safety controls, or restricted for one person with a strike 2.
- Assumptions: a 5% seller fee (Individual Creator tier); the marketplace is school-only for now; time-based steps run when someone opens the marketplace (no scheduler yet); mild insults like "you idiot" count as bullying.
- Not built here: payouts to mobile money or bank (needs the licensing route, decision 14), seller identity checks, disputes after settlement (clawback), appeals, cross-school marketplace and digital goods, true end-to-end encryption with the two-approval recovery design (decision 18 still open), typing indicators and online status, reels and video.

## Batch 6: layout, themes, analytics, voting (added 2026-12-12)
- **Phones and tablets**: the sidebar becomes a drawer behind a menu button and closes after you pick a page; wide tables scroll inside their card, so the page never scrolls sideways; form fields are 16px so phones don't zoom in.
- **Sidebar**: on a computer, the button at the top left hides and shows it. The choice is remembered on that device.
- **Themes**: Light, Dark or Device (follows the phone or computer setting), plus five accent colours (green, blue, purple, maroon, gold), in the sidebar footer. Stored in cookies and applied before the page paints, so there is no flash.
- **Analytics** (`/analytics`, admins and HODs; custom roles can be given it): enrolment, 30-day attendance, fee collection and weekly active users at the top; daily attendance; attendance and enrolment by class; subject averages; assignment hand-in; fee collection by term; and community activity. Every chart has a table view, and money figures show only to people who can see fees.
- **Voting** (`/voting`): admins (or a custom role) run polls and elections for everyone, staff, students or parents. Elections always use a secret ballot: a ballot row never holds the voter, and the audit log records that someone voted, never their choice. One vote per person, enforced by the database, and a cast vote can't be changed. Results show live or only after closing; turnout shows throughout. Text goes through the content filter. Voting can be switched off from Safety controls.
- Assumptions: an attendance rate is present or late out of all marks except excused; HODs see analytics for the whole school; only admins run votes by default.
- Not built here: ranked-choice and multi-seat elections, voting by class, exporting analytics, date-range filters.

## Error pages and maintenance (added 2026-12-14)
- One look for every status screen: `src/components/errors/`. Not found (`not-found.tsx` at the root, in `(app)` and `(site)`), no access (`/denied`), session ended (`/login?ended=1`, sent by `requireCtx` when a stale session cookie is present), something went wrong (`error.tsx` per group and at the root, plus `global-error.tsx`), maintenance and offline (`public/sw.js`).
- Error screens show only a reference (Next's digest), never the error message. `src/instrumentation.ts` logs every server error as one `[educom]` JSON line with that digest; `/api/errors` logs browser errors and "Report this problem" notes. Search the Vercel runtime logs for the reference.
- Record ids in the address bar go through `idParam` (`src/lib/ids.ts`), so a bad id shows "We couldn't find that" instead of a database error.
- Error screens carry `<meta name="educom-error">`, so the offline worker never saves them over a real page. During an outage (5xx) or maintenance the worker shows the saved copy where it has one.
- Maintenance mode: set `MAINTENANCE_MODE=1` (optional `MAINTENANCE_MESSAGE`, `MAINTENANCE_UNTIL`) in Vercel and redeploy. Pages show the maintenance screen, the APIs answer 503 `unavailable`; installers, app updates and `/api/version` keep working. Remove the variable and redeploy to end it.

## Run it

This is the `web/` app of the EDUCOM monorepo (see the root README). Install from the repo root, run the rest in `web/`:

```bash
npm install                       # at the repo root: installs brain, web, mobile and desktop
cd web
cp .env.example .env.local        # set DATABASE_URL and PAYMENTS_WEBHOOK_SECRET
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
| master@educom.test, master2@educom.test | System Masters (two, so level 0 and support sign-in can be approved) |
| dba@, security@, support@, dataentry@educom.test | System Operators, one per job function |
| hod.arts@, finance@, librarian@, transport@, matron@, stores@, hr@, counsellor@demo.educom.test | Arts HOD and every non-teaching office (the counsellor is the safeguarding officer) |

The rows after sysadmin come from `scripts/seed-chain.sql` (run it after seeding; it copies the admin's password).

The API contract (`.proto`) and the code generated from it now live in `brain/`; after editing it run `npm run gen:api` (from the root or `web/`).

Checks: `npm test` (grading, promotion, working-day and phone rules), `npm run typecheck`, `npm run lint`, `npm run build`.

## What's in this slice

| Area | Where | Notes |
|---|---|---|
| Sign-in, one login for many schools | `src/lib/better-auth.ts`, `src/lib/auth.ts`, `src/app/login` | Better Auth: email + password (existing scrypt hashes kept), database sessions, two-factor and api-key plugins, rate limits in Postgres. EDUCOM rules (lockout, strikes, session limit, active school) are Better Auth hooks. School switcher (decision 22). |
| Chain of authority and dashboards | `src/lib/chain-rules.ts`, `src/lib/approvals.ts`, `src/app/(app)/platform`, `src/app/(app)/dashboard` | All 8 levels of spec 3.1. EDUCOM staff land on the platform console (schools, chain, payouts, activity); school staff get one dashboard built from their roles (admin, bursar, HOD, teacher, library, transport, boarding, stores, HR) with a "Waiting for you" list of every approval step that is theirs. Kill switch levels 0 (two System Masters) and 1 (region: System Admin asks, Master approves) in Safety controls. Fee payouts are released from escrow by EDUCOM only (sandbox). ASSUMPTION: level 0 uses two-step codes instead of biometrics. |
| Public website | `src/app/(site)` | Home, pricing, developers, API reference (`/docs/api`) and book-a-demo form (requests in the `leads` table, listed at `/leads` for System Admins). |
| Developer API | `proto/educom/v1/educom.proto`, `src/lib/rpc`, `src/app/api/rpc` | ConnectRPC v1 (Connect protocol and gRPC-Web; JSON or binary) at `/api/rpc`, with Better Auth API keys made at `/api-keys` (Institution Admin). Scoped, per school, never more than the key's owner may do; 120 calls a minute. The .proto is served at `/api/rpc/educom.proto`; `/docs/api` is rendered from it. REST v1 at `/api/v1` (`src/lib/rest`, `src/app/api/v1`) runs the same ConnectRPC methods in-process and returns the same JSON, with plain HTTP statuses and an OpenAPI 3.1 file at `/api/v1/openapi.json`; add a row to `src/lib/rest/endpoints.ts` for each new method. The docs recommend ConnectRPC. After editing the .proto run `npm run gen:api` (Buf) and commit `src/gen`. |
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

File uploads (held until an abuse-image scanner is connected). Publish and correction
events are logged as `notify.*` audit entries for a notifications module to pick up.
