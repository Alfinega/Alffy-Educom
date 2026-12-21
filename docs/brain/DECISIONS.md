# Decisions

## 2026-12-18
- D-EDU-001 Project brain at `docs/brain/`, not `brain/`, because `brain/` is an existing code workspace named by the owner.
- D-EDU-002 Move only the sign-in page into the `(site)` route group so it gets the public header and footer; keep `actions.ts` and `mfa/` where they are so every existing import and redirect is unchanged.
- D-EDU-003 Left panel copy is taken from claims the public site already makes (home and features pages); nothing new is claimed. The fee and SMS cards are labelled illustrative in code and hidden from screen readers.
- D-EDU-004 On phones the form comes first and the introduction follows, so signing in is never pushed below the fold.

## 2026-12-19 · C-EDU-002 multi-campus
- D-EDU-005 Campuses are their own table; classes (streams), staff memberships, fee items, hostels and routes get a nullable campus_id. Null means "every campus", so single-campus schools need no extra setup.
- D-EDU-006 Departments become records (departments table) but memberships.department and subjects.department keep the name as text, so the 60+ places that read them keep working. Renaming a department renames it on staff roles and subjects in one transaction.
- D-EDU-007 Campus scope is applied in one place, visibleStreamIds: an Institution Admin or HOD whose every staff role is tied to campuses sees only those campuses' classes. Staff stay scoped by what they teach. Students and parents stay scoped by relationship. EDUCOM staff see everything.
- D-EDU-008 The migration creates a "Main campus" (code MAIN) for every school and places every existing class there, so live data keeps behaving as today. One main campus per school is enforced by a partial unique index.
- D-EDU-009 Each feature goes live only through a pull request the owner approves (his choice, 19 Dec). Schema changes also need `npm run db:migrate` against the live database at merge time, which is part of that approval.

## 2026-12-19 · C-EDU-003 school onboarding
- D-EDU-010 EDUCOM sets up schools (System Admins and Masters), from the platform console. Self-service sign-up waits for billing and payments, so nobody can create a school that nobody pays for or checks.
- D-EDU-011 A new school starts Ugandan: country UG, UGX, the stages it picks (Nursery, Primary P1 to P7, O-Level S1 to S4, A-Level S5 to S6; the last level graduates), one stream "A" per level on a main campus, an active first year with three terms and three-week holidays, starter departments, and a short list of common subjects. Everything is editable afterwards; nothing claims to be the full NCDC list.
- D-EDU-012 The first Institution Admin gets a temporary password shown once to the EDUCOM staff member, who passes it on privately; an existing EDUCOM account is linked instead and keeps its password (one login across schools, decision 22).

## 2026-12-19 · C-EDU-004 school billing
- D-EDU-013 Plans: the five priced tiers of spec 4.4 (owner's pick, 19 Dec 15:44 UTC): Trial, Basic, Standard, Premium, Enterprise. Stored as rows a System Master can edit, not hard-coded. Starting values: price at the low end of each spec range, limits at the high end, UGX at 3,700 per US dollar (Trial free, 30 days, 100 students, 20 staff; Basic UGX 92,500, 500 / 50; Standard UGX 277,500, 2,000 / 200; Premium UGX 740,000, unlimited; Enterprise agreed per school). These starting values are placeholders for the owner to confirm.
- D-EDU-014 Amounts in whole UGX like the rest of EDUCOM; the US dollar price is kept for reference only. Annual billing = ten months' price.
- D-EDU-015 Schools that exist when the migration runs become pilots: Trial plan with no end date, so the live pilot school is never charged or locked by the new rules until EDUCOM picks its plan. New schools from onboarding start a 30-day trial.
- D-EDU-016 Dunning: past due 7 days after an invoice's due date, read-only 21 days after (an expired trial follows the same days from its end). Read-only uses the existing read-only mechanism, so pages stay visible and the school admin can still see Billing. EDUCOM staff are never locked.
- D-EDU-017 Payments to EDUCOM are recorded by hand (bank, MTN MoMo, Airtel Money, cash, with a reference). Taking them inside EDUCOM waits for the payment provider account. Per-tier module gating is not built: the spec does not say which modules each tier gets (a `features` column is ready for it).

## 2026-12-19 · C-EDU-005 daily jobs, outage exam time, encrypted IDs, passwords
- D-EDU-018 One daily Vercel Cron call (21:00 UTC = midnight Kampala; Vercel's free plan allows daily crons) runs every time-based job: billing, marketplace time-outs, overdue exam attempts, fee settlements, expired support sign-in, sealing old ID numbers. Each job is independent and safe to run twice. The route refuses calls without CRON_SECRET.
- D-EDU-019 Outage extra time (spec 5.9, safeguard 5): EDUCOM records an outage after it ends (platform-wide or one school). Every attempt it overlapped gets the overlapping minutes added; attempts the system auto-submitted during it (or within the exam's grace after) are reopened with their saved answers. A student's own submission is never reopened. Overlapping outages are refused so minutes are never given twice. The answer lock trigger allows only that reopen, inside a transaction that names the attempt.
- D-EDU-020 National ID numbers are sealed with AES-256-GCM under a purpose key derived (HKDF) from the existing MFA_ENCRYPTION_KEY, so no new secret is needed. Old plain values stay readable and the daily job seals them.
- D-EDU-021 Passwords: at least 12 characters, and refused if found in known breaches (Have I Been Pwned range check: only 5 characters of the SHA-1 leave EDUCOM). If the check service can't be reached, the change is refused with a "try again" message. PASSWORD_BREACH_CHECK=off turns the check off.

## 2026-12-19 · C-EDU-007 data protection records (Uganda DPPA 2019)
- D-EDU-025 A "Data protection" page per school (and a platform-wide section for EDUCOM staff): the data protection officer, a log of requests about people's data (see, correct, delete, object) with an answer-by date, and a breach register with when it was reported to the Personal Data Protection Office and when people were told. The number of days to answer is the school's own setting (default 30); EDUCOM does not hard-code legal deadlines, which the school's adviser confirms.

## 2026-12-19 · Encrypted chat design (proposal, awaiting the owner's yes; nothing built)
- P-EDU-001 Messages locked on the sender's device with a per-conversation key; that key also locked to a per-school safeguarding key, so EDUCOM's servers can't read chats. Opening a chat only in an approved support sign-in or an open safeguarding case: written reason, second approver, time limit, every opened message logged. Chats with a child always openable this way and never disappearing. Described to schools as "encrypted chat with logged safeguarding access", not strict end-to-end encryption. Costs: content filter moves to the device; lost-device recovery through the safeguarding key.
## 2026-12-19 · C-EDU-010 library and stores per campus
- D-EDU-027 Books and stock items can belong to one campus or be shared (blank). Staff limited to a campus manage only their campus's and shared records, and new records they add go to their own campus (they can't file under another campus or as shared). Students and staff reading the catalogue see every book with the campus that holds it, so they can ask for it. Loans, fines and reservations follow the book's campus.
## 2026-12-19 · C-EDU-012 encrypted chat (approved P-EDU-001)
- D-EDU-029 Chat messages are encrypted in the sender's browser. Each person has an identity key locked with their own chat passcode (at least 10 characters; EDUCOM stores only the locked copy and the device keeps an opened, non-exportable copy). Each chat has a key per version, wrapped to every member and to the school's safeguarding key; the server refuses a new key version without a safeguarding copy. The school key is held by safeguarding leads (each with their own wrapped copy) and is also wrapped to EDUCOM's platform key, held only by System Masters. A lead opens a chat only through a request on an open case, with a written reason (20+ characters), approval by a different lead, and a time limit (15 to 120 minutes); EDUCOM support opens one only inside an approved support sign-in and only if the signed-in staff member holds the platform key. The server logs every message it hands to anyone outside the members (chat_access_log) and audits each opening. The content filter now runs on the sender's device and sends only flagged excerpts to open a safeguarding case. Older messages stay readable as before (server-side encryption) until a chat gets its first key; schools without a safeguarding key keep the old chat. Described to schools as "encrypted chat with logged safeguarding access", not strict end-to-end encryption. Leads can no longer browse students' chats at will.
## 2026-12-19 · C-EDU-011 receipts
- D-EDU-028 A receipt shows the figures as they stood when it was issued (paid to date and balance count only payments cleared up to that receipt), so a reprint never changes. Finance staff see any receipt of their school; a student or guardian sees only their own. Schools set the prefix, a line under the school name, a footer, and whether to show invoice items and the balance. A new prefix applies to new receipts only and the running number carries on, so numbers never repeat.
## 2026-12-19 · C-EDU-009 carry-over
- D-EDU-026 Carry-over (Academic Policy Engine): a school sets how many extra failed subjects a student may carry (0 = off, at most 5). A student who meets the average and the core rule, and fails no more than the normal limit plus that number, is promoted with those subjects listed as carried. Never at a graduating level, and a failed core subject still means repeat when core must pass. The carried list is stored with the promotion record; resits of carried subjects are not tracked yet.

## 2026-12-19 · C-EDU-006 live payments and SMS behind configuration
- D-EDU-022 MTN MoMo (Collections, request to pay) and Airtel Money (merchant payments, USSD push) adapters, each switched on only by its environment variables; otherwise the sandbox adapter stays. Taking real money still needs the collection route of decision 14 settled (licensed partner or licence), which is the owner's call.
- D-EDU-023 Provider callbacks are not trusted: MTN and Airtel callbacks carry no signature EDUCOM can check, so each callback only names a reference, and EDUCOM asks the provider's status API before marking anything paid. An amount that differs from what was asked is left pending for staff. The daily job asks about anything still pending after 15 minutes (lost callbacks).
- D-EDU-024 SMS through Africa's Talking (the common Ugandan gateway) when AT_USERNAME and AT_API_KEY are set; email for messages through the SMTP settings already used by the site. Credits and the outbox work as before.

## 2026-12-19 · Payroll by campus
- D-EDU-030 Payroll stays one run per school per month, with campus shown as a breakdown and filter, not one run per campus. Reason: one approval and one bank file matches how a Ugandan school pays; campus totals give the bursar the cost per campus without splitting statutory returns (PAYE, NSSF are per employer, not per campus).

## 2026-12-20 · Events calendar
- D-EDU-031 Events reuse the announcement permissions (announce.send to add or cancel, announce.view to see) and the announcement audiences, so no role needs editing. A repeating event shares one "will you come" answer for every date. Cancelling keeps the record. Reminders go out once per event day, the day before, from the nightly run at midnight Kampala time.

## 2026-12-21 · Rubrics
- D-EDU-032 Rubrics start on assignments, typed one criterion per line ("Spelling | Poor 0 | Good 4"), up to 10 criteria of 2 to 6 levels and 100 points in all. The rubric is fixed when the work is set (no editing after students may have read it). Rubrics for exams and term marks are not built yet.

## 2026-12-21 · Transcripts
- D-EDU-033 A transcript is built live from published results (no stored copy), using the class the student was in at the end of each year. Each term with results counts once in year and overall averages; terms with no published results are listed but left out of the sums. A stored, signed and numbered transcript (for leavers) is not built yet.
