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

## 2026-12-21 · Notification settings
- D-EDU-034 People can switch off school notice topics, not safety ones: warnings about their own account, sanctions and approvals waiting on them always arrive. Everything is on by default, so nothing changes for anyone until they choose. A support session can't change someone's settings.

## 2026-12-21 · C-EDU-018 curriculum foundation (curriculum step 1)
- D-EDU-035 The curriculum belongs to the class level (levels.curriculum: `marks` or `lsc`), so one school runs the new O-Level beside marks-based A-Level and primary. Only O-Level levels may choose `lsc` for now (A-Level's competency-based curriculum is planned for 2028, primary from 2027 pilots).
- D-EDU-036 No backfill: existing levels stay `marks` when migration 0025 runs, so nothing changes on live until a school admin switches S1 to S4 on the new Curriculum page (one button). New schools from onboarding start O-Level on `lsc`.
- D-EDU-037 Classes on `lsc` show no class position, GPA, A to F grade or pass-mark colouring on the results list and report card; learners are listed by name. Marks out of 100 still show until the new gradebook (step 3) replaces them. The grading sheet, promotion and the parent portal's recent grades are unchanged in this step.
- D-EDU-038 The NCDC subject list is a starting point the school edits: compulsory in S1–S2, compulsory in S3–S4 and the S3–S4 elective group are fields on each subject. Religious Education is two subjects (CRE, IRE) in the "religious" group, one of which a learner takes. UNEB subject codes are left blank (not in the research); the school fills them. Adding the list never removes or renames a school's subject; a taken code gets a number (PE2).
- D-EDU-039 LIN and UNEB index numbers are unique within a school, stored upper-case, and checked loosely (3 to 30 letters, numbers, "/" or "-") because the official formats are unconfirmed. An index number that doesn't start with the school's or a campus's centre number is saved with a warning, not refused.
- D-EDU-040 (C-EDU-019) Form schemas for the curriculum work live in brain/src/schemas.ts with the others, so the mobile and desktop apps can validate the same way; the identifier rule (D-EDU-039) is now the Zod `identifier` schema.

## 2026-12-21 · C-EDU-020 secondary schools only, for now (owner: "zero down the whole system to secondary only for now", 08:28 UTC)
- D-EDU-041 EDUCOM serves secondary schools only (O-Level S1–S4 and A-Level S5–S6) until the owner says otherwise. One list, `OFFERED_STAGES` in `web/src/lib/onboarding-plan.ts`, decides it; adding "primary" or "nursery" back there brings them back everywhere.
- D-EDU-042 Hide, don't delete. The `stage` enum, existing nursery and primary levels, streams and subject stages stay in the database. Classes at those stages are left out of every class list (streamsOf, levelsOf, the teaching pickers), subjects taught only there are left out of subject lists, and editing a subject keeps any nursery or primary stage it already had. New schools can't pick nursery or primary. Live has one school (the demo) with 10 such classes and 0 learners in them.
- D-EDU-043 Public pages say "secondary schools" and "students" (not "pupils", which Ugandan secondary schools don't use).

## 2026-12-21 · C-EDU-021 topics, competencies and electives (curriculum step 2)
- D-EDU-044 The syllabus is entered per school: topics belong to a subject, a class level and a term (1 to 3), each with one competency, an optional theme and number of periods, and any number of learning outcomes with an optional sub-topic and types k, u, s, v, gs (knowledge, understanding, skills, values, generic skills). EDUCOM ships no NCDC syllabus text; schools load their own.
- D-EDU-045 Import is Excel only (.xlsx, up to 900 KB and 3,000 rows), one row per learning outcome with the topic columns repeated, read with read-excel-file and written with write-excel-file (the old SheetJS `xlsx` package on npm is unmaintained and has open advisories). A file is checked first and nothing is written while any row has a problem; problems are listed by spreadsheet row. Import adds topics and outcomes and updates a topic's competency, theme and periods; it never deletes. The template's example rows ("Example topic") are skipped. An exported sheet can be edited and imported again.
- D-EDU-046 Topics can be changed by an admin (settings.manage) or by a head of department for subjects in their department; teachers (grades.enter) can read them and download them. Parents and learners can't see this page.
- D-EDU-047 S3 and S4 are the last two O-Level class levels. A learner takes 1 or 2 electives from subjects with an S3–S4 elective group; a compulsory subject can't be an elective. A total other than 8 or 9 subjects is saved with a warning, not refused, because a school's compulsory list may differ. Choices are recorded by staff with students.manage.
- D-EDU-048 "Fixed from S3": once an S4 (exam year) learner has electives, only an admin can change them, and a reason is required; the before, after and reason go to the audit log. S3 choices can still be corrected by staff.

## 2026-12-21 · C-EDU-023 competency gradebook (curriculum step 3)
- D-EDU-049 One score per learner per topic per term, on the 0 to 3 scale to one decimal: the topic's Activity of Integration result. A teacher types 2.4, or a raw mark like 7/10 which is scaled to 3 (2.1). Descriptors: 2.5 and above Outstanding, 1.5 to 2.49 Moderate, below 1.5 Basic. Learning-outcome-level scores are not stored (the topic score is what report cards and UNEB use).
- D-EDU-050 The sheet works like the marks sheet: draft, submitted, published, with the school's existing publishing and lock-after-submit settings and the same people (teachers for their assigned class and subject, HODs for their department, admins). A published sheet changes only after the HOD or an admin reopens it with a reason (decision 11), kept in the audit log.
- D-EDU-051 Per learner, subject and term the sheet also holds a generic skills comment and a remark (text, no score); in the last term of the year it holds the end-of-year assessment score. The year's level = coursework (average of the year's topic scores) × weight + end of year × the rest; the weight is a school setting, 20% by default. Without an end-of-year score the level is shown as incomplete.
- D-EDU-052 In S3 and S4 an elective subject's sheet lists only the learners who chose it (C-EDU-021); compulsory subjects list everyone.
- D-EDU-053 Projects: title, term, optional subject, and implementation, reporting and dissemination each 0 to 3; the project score is their average. One project per learner can be marked as the one for UNEB, and only in S3 or S4; marking another moves the mark.

## 2026-12-21 · C-EDU-024 LSC report card, transcripts and UNEB results (curriculum step 4)
- D-EDU-054 The LSC report card is built only from published competency sheets, so parents and learners never see scores still in draft or waiting for the HOD. Per subject: each topic of the term with its competency, the learner's score to one decimal and descriptor, the term average of the topics scored, the generic skills comment, the remark and the teacher's initials (the teacher assigned to that class and subject, else whoever last saved the sheet). Then projects of the term, and in the year's last term the end-of-year summary (coursework, end of year, level out of 3 at the school's weight, 20/80 by default), and a key of terms. No position, GPA, pass mark or A to F grade.
- D-EDU-055 Attendance on the card is days present (on time or late) out of days marked in the term's dates; nothing is shown when no day was marked. Clubs and games, and class teacher and head teacher comments, stay as signature lines for now (no data for them yet).
- D-EDU-056 The held transcript (C-EDU-016, PR 76) is folded into this change rather than merged as it was. A year is shown the LSC way when the class level the learner was in follows the LSC today (levels.curriculum has no history); marks years keep PR 76's layout. Overall average and GPA are shown only when there are marks years.
- D-EDU-057 UNEB results are typed in by a school-wide admin (Institution Admin or system staff; HODs can view) for an S4 class on the LSC and the year the candidates sat, from UNEB's release: A to E per subject the learner sits (S3–S4 compulsory subjects plus their electives), the project grade on its own, and Result 1, 2 or 3. EDUCOM never works grades or results out (UNEB's cut-offs aren't published); it only warns about entries UNEB wouldn't award (Result 1 without a project grade, Result 1 with all E, missing grades). A row left blank removes that learner's record. Each save is audited.
- D-EDU-058 uneb_results stores each subject's code and name with the grade and the index number at the time of saving, so the record still reads the same if a subject is renamed or an index number is corrected later. One record per learner per year.

## 2026-12-21 · C-EDU-025 UNEB continuous assessment pack (curriculum step 5)
- D-EDU-059 The score sent per subject is the average of the learner's topic (AOI) scores in the terms UNEB counts, from published sheets only, to one decimal; each counted term's average is listed too. EDUCOM keeps one score per topic, so it doesn't make up a separate "subject achievement score"; that column waits for UNEB's capture template (R-EDU-037).
- D-EDU-060 Counted terms are a school setting (settings.uneb), defaulting to S4 terms 1 and 2 (UNEB's March 2026 circular) and S3 all three terms, because UNEB changes them each year.
- D-EDU-061 A candidate is complete when they have a UNEB index number, a LIN, a published score in every counted term of every subject they sit (S3–S4 compulsory plus their electives), and a scored project marked for UNEB. The list names every gap per candidate.
- D-EDU-062 "Mark as sent to UNEB" (school-wide admin) locks that class's counted-term sheets (no save, no reopen) and its learners' UNEB projects (no change, no removal, no new UNEB project) for the year. Unlocking needs a reason of 10 characters or more. Submit, unlock, settings and every CSV download are audited. HODs can view and download; teachers can't open the page.
- D-EDU-063 Deadlines come from the school (up to four, name and date). The daily job reminds Institution Admins in the app 14, 7 and 1 days before each one (notice topic "results"), with a link to the pack.

## 2026-12-21 · C-EDU-026
- D-EDU-064 Every file EDUCOM's curriculum work imports or exports is an Excel workbook (.xlsx), never CSV: the owner asked for xlsx for the syllabus import (21 Dec 08:31 UTC) and repeated it for the UNEB pack (10:14 UTC). New imports and exports follow the same rule. Older modules that still use CSV (for example bulk import) are unchanged until the owner asks.

## 2026-12-21 · C-EDU-027 Add user
- D-EDU-065 Level rule (default chosen for the owner, his to change): HOD and above may add accounts. Each adds only roles below their own rank (rbac.ts RANK); a System Master, at the top, may add any role, including another System Master. Staff, parents and students add no one. The Settings "Add person" form now follows the same rule, so an Institution Admin can no longer add a second Institution Admin (a System Admin or Master does that); parents can still be added there.
- D-EDU-066 Scope: school roles go into the school that is open. Platform roles (System Admin, System Operator, System Master) are added only by System Masters and Admins. A System Operator, ranked above school roles, may add Institution Admins, HODs, staff and students in any school it opens (literal level rule; see R-EDU-040). An HOD adds staff only to their own department(s), can't give finance access, and adds students to any class they can see. Anyone limited to some campuses adds staff and students only on those campuses (campusLimit, visibleStreamIds).
- D-EDU-067 Students: "Enrol a new student" is a short form that fills the full enrolment record through the same enrolInTx as the wizard (class capacity, plan limit, numbering, one primary guardian, enrolment and data-privacy consent required, media and cross-border consent off, standard fees). A sign-in is optional at enrolment. "Give an enrolled student a sign-in" links a new login to an existing student record (students.user_id), which nothing in the app did before.
- D-EDU-068 A student's sign-in needs an email of its own (users.email is required and unique); an email already used by any EDUCOM account is refused for a student.
- D-EDU-069 A platform role is given to a new email, or to an existing account that has no platform role yet; this page never changes or removes someone's platform role. Add user is refused during a support sign-in (it issues credentials).

## 2026-12-21 · C-EDU-028 (amends D-EDU-065 and D-EDU-066, append-only)
- D-EDU-070 Owner's choice ("Tighten, then merge", 14:43 UTC): only the platform owner's own System Master account adds a System Master, and only System Masters and System Admins add Institution Admins. System Operators still add HODs, staff and students. The owner's account is named by email in the server setting EDUCOM_OWNER_EMAILS (comma separated, kept out of the public repository). While it is not set, nobody can add a System Master through the app.

## 2026-12-21 · Data protection controls
- D-EDU-072 The audit log is made write-once in the database itself (triggers), so no code path or admin can quietly change history; a school that is deleted keeps its audit rows. The download cap counts files with personal data (UNEB pack, payroll payment file) per person over a rolling 24 hours, default 20, set by the school between 1 and 500.
## 2026-12-21 · Parent consent
- D-EDU-071 Parents act on consent from the portal, but only media consent switches by itself: withdrawing consent to the school keeping records, or to storage outside Uganda, can clash with the school's legal duties and EDUCOM's hosting, so it becomes a data protection request that the school must answer by its set deadline. Every change is kept in consent_changes. EDUCOM does not yet hide or remove anything when consent is withdrawn (there are no photo or media uploads yet); staff see warnings on the student's record.

## D-EDU-073 · 2026-12-22 · New-curriculum promotion is a school policy, defaulting to "everyone moves up"
- Classes whose level follows the Lower Secondary Curriculum are promoted by a school setting, not by marks: "all" (default) moves every learner with published scores up and the school holds back any learner by hand; "levels" moves a learner up when the average of the subjects' year levels reaches a minimum (default 1.5, Moderate), no more than a set number of subjects are at Basic (default 3), and optionally a scored project exists that year. Assumption: Uganda's competency-based curriculum discourages repetition, and no NCDC promotion rule was found (R-EDU-031 research), so the default leaves the decision with the school.
- The year level is the existing year-end summary (coursework and end-of-year assessment, the school's LSC weight). No distinctions on the new curriculum, since learners aren't ranked.
- When the next level is not on the new curriculum (S4 into S5), the page warns that entry usually depends on UCE results; the school checks each learner before applying.
- Carried subjects from marks promotions are stored as resits (pending until the school records passed, failed or waived).

## D-EDU-074 · 2026-12-22 · VAT and plan modules
- VAT is one EDUCOM-wide setting (rate, whether plan prices include it, EDUCOM's TIN), saved by a System Master and applied to invoices issued afterwards. Default: no VAT, so nothing changes until the owner sets it. Each invoice stores the amount before VAT, the rate and the VAT, so later changes never rewrite old invoices. Whole UGX, rounded.
- A plan's module list uses the kill-switch module keys (rbac FEATURES). An empty list means every module, so existing plans keep everything until the owner ticks modules off. A left-out module disappears from the school's menus, its pages send people to "no access" with the plan as the reason, its permissions are removed and its actions are refused. EDUCOM staff keep every module so they can support the school.

## D-EDU-075 · 2026-12-22 · How the records limit and cross-school alerts work
- The spec's "over 1,000 records in an hour" is a per-person limit for people and a per-key limit for API keys, counted across downloads and API lists, with a school setting from 100 to 100,000 (default 1,000). The daily download count (C-EDU-030) stays as well. EDUCOM System Masters and Admins are not limited. A request that would cross the limit is refused whole, not cut short.
- Two-person approval for deletes of over 100 records: EDUCOM has no bulk delete today (D-EDU-072), so there is nothing to gate; any bulk delete added later must use two-person approval.
- Cross-school alerts start with student records (the student page and the API), the data most worth protecting; scoping already blocks the access. Other record types can call the same helper.

## D-EDU-076 · 2026-12-22 · Under-13 sign-ins and sealed medical records
- A learner under 13 (by date of birth, on Kampala's date) gets a sign-in only while a parent's data protection consent is on record; withdrawing it (once the school acts on the parent's request) stops sign-in with a message that doesn't state the learner's age, since anyone can type an email at sign-in. Learners 13 and over are unaffected. Assumption: the spec's under-13 rule (12.3); Uganda's Act needs parental consent for every child, which enrolment already captures.
- Medical records use the same AES-256-GCM sealing as national ID numbers (D-EDU-020), with a separate purpose key, stored as { _sealed } in the existing health column, so no migration and old rows keep working until the daily job seals them.

## D-EDU-077 · 2026-12-22 · Excel in bulk import
- Bulk import now takes .xlsx as well as CSV and offers Excel templates (following D-EDU-064 for new work), while CSV keeps working for schools that already use it. The Excel file is read in the person's browser and turned into the same rows the CSV path checks, so no file is uploaded or stored ("uploads wait" still holds). Only the first sheet is read.
- The student template is every field of the enrolment form (38 columns). Assumption: the spec's "58-field template" counts the form's sub-fields differently; every field EDUCOM's enrolment form has is covered, and nothing the form lacks was invented.

## D-EDU-078 · 2026-12-22 · Report cards as PDF files
- PDFs are drawn on the server with pdfkit and its standard fonts, so they look the same in every app and need no browser or font files. The content matches the printable report card page (published results only). A class PDF has one learner per page for bulk printing.
- Email goes one message per learner, only to that learner's guardians, with the PDF attached and the school's email as the reply address. Sending needs grades.publish and a ticked confirmation that results are final, because an email can't be taken back. When EDUCOM's email isn't set up, nothing is sent and the sender is told to print instead.
- A class download counts as a personal-data download (daily cap) and its learners count toward the records-per-hour limit; a single learner's card doesn't, since parents download their own child's.

## D-EDU-079 · 2026-12-22 · Searching the audit log
- Search stays inside one school, for people with audit.view, as before. Filter values are checked against a fixed pattern before they reach the database (ids must be ids, actions and record types plain words), and words in the details are matched literally. Dates are Kampala calendar days, and the To day is included in full.
- The CSV download is capped at 10,000 rows, guarded against spreadsheet formulas (safeCell), counted as a personal-data download because the log holds names, emails and IP addresses, and itself written to the log with the filter used.

## D-EDU-080 · 2026-12-22 · Parent change requests and permission slips
- A parent never changes the school's records directly: a request holds only the fields that differ, the office sees the old and new values side by side, and approving applies them in one transaction. One request at a time per parent and child keeps it simple. Medical values in a request are sealed like the student record (D-EDU-076). This is the parent's right to correct data under Uganda's Data Protection and Privacy Act 2019; the learner's name, date of birth and other identity fields stay with the office, because they need documents.
- A permission slip's signature is the parent typing their own full name in their own signed-in account, with the time and account recorded. The parent signs; EDUCOM never signs for them. Answers can change until the end of the last day (Kampala) or until staff close the slip. Class teachers can only send to their own classes; a whole-school slip needs a school admin.
## D-EDU-081 · 2026-12-22 · Welcome emails and school email settings
- The welcome email never carries the temporary password: it tells the new admin that EDUCOM gives it separately. The System Admin still sees it once on screen, as before. Email from a school keeps EDUCOM's verified sending address and shows "{school} via EDUCOM" as the name, with replies going to the school, so mail isn't treated as spoofed.
- The school colour is used where EDUCOM draws for the school (email header, report card PDF). The web app keeps EDUCOM's own colours, so every school's screens stay readable in light and dark modes.
- A school can turn off ways of paying it doesn't take (MTN MoMo, Airtel Money, bank, cash). This only limits what EDUCOM offers and accepts; it changes no payment provider keys. Currency stays UGX for now.
## D-EDU-082 · 2026-12-22 · The school's own data export
- A school can take a copy of its records (data portability, and a backup it controls) as one Excel workbook. National ID numbers and medical records stay sealed in EDUCOM and are not in the file; they are given only through a data protection request, because a lost spreadsheet is the most common way such data leaks.
- Only Institution Admins (and EDUCOM staff) can download it. It counts as a personal-data download and each learner, guardian and staff member counts toward the records-per-hour limit, so a large school raises that limit for a moment on purpose, which is itself logged.

## D-EDU-083 · 2026-12-22 · Finance reports
- "Collected" for a term counts cleared payments against that term's invoices, capped at each invoice's amount due, so an overpayment doesn't inflate the rate. "Money in" and "money out" for a term count what cleared or was spent between the term's start and end dates, which is a different question (cash flow) and is labelled as such. The 12-month table shows both by month in Kampala time.
- Expenses are recorded by people with fees.manage and are never deleted; a wrong entry is voided with a reason and stays visible, struck through. The finance report download holds totals only (no names), so it is logged but not counted as a personal-data download.

## D-EDU-084 · 2026-12-22 · Refunds
- A refund comes only from a cleared fee payment, for at most what is left after earlier refunds that weren't turned down. One person with fees.manage asks and a different person approves (two-person rule); then it is paid back by hand and marked paid with a reference. EDUCOM doesn't send refund payouts itself yet.
- If the payment is still in EDUCOM escrow, the refund comes out of escrow and the school is owed that much less (escrow -R, school_payable +R). If the payment was already paid to the school, the school pays it back from its own account and EDUCOM's ledger isn't touched; the refund records which. A payment with a refund still being decided is held back from settlement so the refund can come out of escrow.
- A payment counts for its amount less what was refunded everywhere (invoice status, balances, settlement, reports, dashboard). Once fully refunded its status is "refunded".

## D-EDU-085 · 2026-12-22 · Billing cycles
- The term invoice stays the unit of accounting. A family that pays monthly gets the same invoice split into monthly parts (one per month from the due date to the term's last month, at least 2 and at most 4); payments go to the earliest part first, and a part still owed after its date shows as late. A family that pays annually gets every later term of the year invoiced when the first is made, due the same day, for the terms whose fee items are already set; the others follow when the school creates them. Termly stays the default.
- Assumption: even monthly parts suit Ugandan schools that allow monthly payment; schools that agree other splits can still take part payments at any time.

## D-EDU-086 · 2026-12-22 · Statements and matching
- The income statement is on a cash basis (when money came in or went out), because that is what a school's bank and MoMo statements show; the finance report (D-EDU-083) covers billed against collected per term. EDUCOM has no record of assets, so there is no balance sheet.
- Debts are aged from each amount's due date into 5 bands (not yet due, 1 to 30, 31 to 60, 61 to 90, over 90 days late); a monthly part counts from its own date.
- Statement matching reads the file in the browser and sends only the rows; nothing is stored (uploads still wait). A line matches a payment by its transaction or receipt number, otherwise only when exactly one unmatched payment has the same amount within 3 days, so a guess is never made between two candidates. Dates are read day first, as in Uganda.

## D-EDU-087 · 2026-12-22 · Tax engine
- School fees are not taxed by EDUCOM. The tax a school handles in EDUCOM is withholding tax: the school keeps part of a supplier's payment back and pays it to URA. EDUCOM also shows VAT on its own invoices to schools by month (C-EDU-032 set the rate).
- EDUCOM does not assert tax law. Withholding starts switched off; the school enters its own rate (0 to 30%), the smallest payment it applies to, and its TIN, and the page says to confirm them with URA or an accountant. Only someone with settings.manage can change them, and each change is audited.
- The rate is worked out when an expense is recorded and kept on it, so a later change of rate does not rewrite past months. The expense amount stays the supplier's full bill (the school's cost); the withheld part is shown beside it and listed under Fees, Withholding tax. A supplier with an exemption is recorded with the box ticked and nothing withheld. A voided expense drops out.
- The withholding download lists suppliers, not learners or staff, so it is audited but not counted against the personal-data download limit.

## D-EDU-088 · 2026-12-22 · Receipt designer and check codes
- A school chooses the paper (A4, A5 or an 80 mm receipt printer), the line under its name, the footer, and whether to show the items, the balance, the school colour, who received the money, lines to sign and stamp, and a check code. The preview in Settings uses made-up details, never a real family's. The logo waits for uploads.
- Every receipt can carry a check code. Anyone with the receipt number and code can confirm on EDUCOM's public Check a receipt page that it is genuine; the answer gives the school, amount, date, any refund, and only the learner's initials, so holding a receipt reveals little more than the receipt itself. The code is worked out from the payment and a server secret, not stored, so it can't be read from the database or guessed (about 50 bits). Old receipts get a code too, since it depends only on the payment.

## D-EDU-089 · 2026-12-22 · Paying EDUCOM and SMS credits
- A school admin (settings.manage) can buy SMS credits and pay EDUCOM's invoices from Billing. Mobile money in the app is offered only for a network whose EDUCOM account is connected (MTN or Airtel keys set); it prompts the payer's phone and the payment completes when the network confirms, checked with the network as for fees. Until then schools pay by bank: an SMS order gets a reference (SMS-…) to quote, and EDUCOM staff mark it Money arrived (credits added) or Turn down (with a reason the school sees). A school can cancel a bank order that hasn't been confirmed, and has at most 3 SMS orders waiting.
- The SMS price is set by a System Master (0 = not for sale) with a smallest order; VAT follows EDUCOM's VAT setting for plans. The bank details schools see are written by EDUCOM staff on Platform billing.
- Credits are no longer added free by the school's own admin (the old ASSUMPTION form is removed). EDUCOM staff can still give credits without payment, with a reason, and it is audited.

## D-EDU-090 · 2026-12-22 · Payout accounts and clearance
- EDUCOM releases a school's fee payout only to a payout account that EDUCOM staff have checked. The check is done by a person: confirm the account with the school on contact details found in the school's registration (not ones given with the request), record the registration number (and TIN when there is one), confirm the name on the account is the school's, and write how it was confirmed. The person who asked can't check it. No outside identity service is used yet.
- A school's first account can be used once checked. A changed account can be used only 48 hours after its check, and payouts wait until then; when one is asked for, every other school admin gets a notice and the school's own email address gets a message, so a hijacked admin account can't redirect money quietly. A school admin (settings.manage) asks; the full number is shown only to school admins and EDUCOM staff.
- Clearance by country: a System Master marks a country cleared only with the route (licence or licensed partner), its reference and the date. Real mobile money for fees and wallet top-ups works only in a cleared country; elsewhere payments use the sandbox and staff confirm them. Payments to EDUCOM itself (its own invoices and SMS credits) are EDUCOM's own sales, not money held for schools, so they don't need this clearance.

## D-EDU-091 · 2026-12-22 · Money-laundering checks
- Four rules run each night on cleared fee payments, wallet top-ups and refunds: one cash payment at or over the cash limit; 3 or more payments from one phone within the window, each under the limit but together at or over it; one phone paying for many learners in 2 or more schools within 30 days; a refund asked for on an invoice paid more than it was due. Phones are compared in one form (256…).
- The limits (default UGX 20,000,000, 7 days, 5 learners) are EDUCOM's own settings, changed only by a System Master, and are not stated as Uganda's legal thresholds. An alert asks a person to look. EDUCOM staff close it as not suspicious (with why) or reported (with the report's reference); reports to the Financial Intelligence Authority are made outside EDUCOM. Schools don't see alerts, so a school can't warn a payer.

## D-EDU-092 · 2026-12-22 · Email codes and links replace the password, never two-step sign-in
- A person can sign in with a 6-digit code or a one-time link sent to their email instead of a password, but only if they have no two-step sign-in and no role that requires it (System Masters and Admins, accounts marked mfaRequired, and roles in the school's mfaRoles). Everyone else keeps password and code. This keeps the decision of 2026-12-13 (two-step sign-in is the authenticator app only; no codes by message as a second step).
- The send step answers the same whether or not the email can use it, so it doesn't reveal accounts; it sends nothing to an account that can't use it. The rule is checked again when the code or link is used, in case the account was locked or set up two-step sign-in in between. No account is created this way.
- The link opens an EDUCOM page with a Continue button, and only that button signs in, so mail scanners that open links don't use it up. Codes and links last 10 minutes, work once, and are stored hashed; a code allows 3 tries. At most 3 emails per address and 10 per network in 15 minutes, and 10 code tries per network in 15 minutes.

## D-EDU-093 · 2026-12-22 · Passkeys count as two-step sign-in; adding one needs the password
- A passkey signs in on its own, without the password or the authenticator code, because the device's own lock (fingerprint, face or PIN) is required every time (user verification "required") and the key only works on EDUCOM's own site, so it can't be phished. This is the usual industry position for passkeys and fits the 2026-12-13 decision, which was about not sending codes by message.
- People whose role or school requires two-step sign-in must still set up the authenticator app (unchanged), so password sign-in always keeps its second step. Passkeys are open to every role, System Masters and Admins included.
- Adding a passkey needs the account password confirmed within the last 5 minutes, checked inside Better Auth for every route, so a stolen session alone can't add a lasting way in. At most 10 per person. Each add and removal is audited and sends a security notice. Support sessions can't add, rename or remove passkeys.
- Sign-in with a passkey obeys the same blocks as passwords: closed accounts, the lockout, safety locks and the under-13 consent rule.
- Passkeys are tied to the host in BETTER_AUTH_URL (educom.alfinega.com), so they don't work on Vercel preview addresses. Mobile apps are not updated yet.

## D-EDU-094 · 2026-12-22 · How biodata is kept and who sees it; how every student gets a login
- Biodata fields are one list (lib/biodata-fields.ts), all optional so schools fill them over time. Four places: profile (plain: place of birth, languages, district, travel, clubs, sports, talents), private (sealed AES-256-GCM: birth certificate, religion, refugee status, sub-county/parish/village/address, who they live with, parents' details and NINs, orphan status, sponsor, emergency contacts), health (the existing sealed medical record, extended), history (plain: previous class and results, PLE and UCE details, A-level combination).
- Who sees what: private needs the new permission students.private (school admins and EDUCOM system admins); medical needs students.health or students.private (admins and staff in a "Health" department, i.e. the sick bay). Teachers and HODs see profile and past results, and only allergies from the medical record, for classroom safety (before this change, anyone who could see a student saw the whole medical record and the NIN). Opening a student's private or medical details is logged. Saving logs which fields changed, never their values.
- Students who were at the school before EDUCOM: the form and the Excel import take the existing admission number (refused if already used in the school), the date they first joined and the class they joined in, plus past results. A changed admission number doesn't change the username.
- Every student gets a login the moment they're added (enrolment form, Add user, Excel import, admissions); students already enrolled get one from a button on Student logins or the nightly job. Username = school code + "." + admission number in lower case with other characters turned into "_", e.g. mss.adm_2026_0012; a placeholder address ending ".invalid" fills the required email and is never mailed. The starting password is random, kept sealed so the school can print a class list, and forgotten as soon as the student sets their own or an admin resets it; it must be changed at first sign-in. A real email can be added to the same login later. Under-13s without a parent's consent on record still can't sign in (C-EDU-034).

## D-EDU-095 · 2026-12-22 · QR sign-in works like a messaging app's "link a computer"
- The computer gets a random secret in a 2-minute signed cookie; EDUCOM keeps only its hash. The QR code holds only a public id (a link to /qr/<id>), so whoever sees or photographs the code can't use it to sign in themselves.
- A phone already signed in to EDUCOM opens the link, sees the computer's device and network address and a warning not to approve codes someone sent them, and taps the number the computer shows; a wrong number refuses the code. Support sessions can't approve. Only the browser holding the secret can finish, once, and the same blocks as other sign-ins apply at that moment (closed account, lockout, safety locks, under-13 consent).
- The phone's own signed-in session is treated as proof of who it is, so the computer gets a full session without the authenticator code, as with the existing "Is it you?" prompts. At most 30 codes per network in 10 minutes. Scanning opens the web page on the phone; the mobile app doesn't scan codes itself yet.

## D-EDU-096 · 2026-12-22 · How EDUCOM answers attacks on sign-in
- Network blocks: EDUCOM System Admins and Masters can block an address or range (no wider than /8, or /16 for IPv6, and never their own address) for some hours or until lifted. One address with 20 or more failed sign-ins in 15 minutes, across any accounts, is blocked for an hour by itself and staff are told; this stops password guessing spread over many accounts, which the per-account lockout can't see. Blocks apply to every sign-in route (password, username, email code and link, passkey, two-step codes, prompts, QR).
- Devices: each browser or phone gets a random id in a signed cookie kept for a year; only its hash is stored with the person. The "New sign-in" notice used to go out on every sign-in; it now goes out for a new device, a new country or impossible travel, so it means something when it comes.
- Impossible travel: using Vercel's network location headers, a sign-in more than 500 km from the last one at more than 900 km/h is logged, the person is told in the app and by email (when they have a real email), and EDUCOM staff are told. The sign-in itself isn't refused, because network locations can be wrong (VPNs, mobile networks routed abroad); the person decides.
- Reused refresh tokens: EDUCOM's sessions are Better Auth session cookies with no refresh tokens (the mobile app uses the same session), so there is nothing to reuse; nothing was built for this part.
- Sign-up verification: there is no public sign-up; schools are set up by EDUCOM staff and accounts by schools, and demo requests are leads rather than accounts. Nothing was built; revisit if self sign-up is added.

## D-EDU-097 · 2026-12-22 · The safety net
- Erasure (for example after a deletion request): a school admin (private biodata permission) types ERASE with a reason and optionally the data request. The student is hidden from the student list, their enrolments are closed and their login is closed at once; 30 days later the nightly job wipes their personal fields (names become "Erased student", date of birth, IDs, contacts, biodata, medical record, consents) and empties their login and guardians who belong to no other student. Fees, payments and marks stay under "Erased student" with the admission number, because schools must keep their accounts. A standing legal hold stops both the request and the wipe.
- Recovery within the 30 days takes two admins: one asks with a reason, a different one approves; it puts back the student's status, the enrolments it closed and the login exactly as before. Restoring from database backups stays an EDUCOM operations task (Neon restore points), outside the app.
- Legal holds: school admins on single students (from the student's page); EDUCOM staff on whole schools or release any hold (Safety net page). Holds are audited.
- School penalty ladder, applied by EDUCOM staff on Safety net, audited, with the school's admins told: 1 warning; 2 restrict chosen features; 3 read-only; 4 suspended, everyone but the school's admins signed out and kept out (needs a System Master); 5 terminated, admins can read and export for 30 days (needs a System Master). Lifting is the same page. EDUCOM staff keep full access so they can help.
- Break-glass: an owner (EDUCOM_OWNER_EMAILS) can make an emergency System Master account whose password is shown once. It can sign in only while BREAK_GLASS_UNTIL in Vercel is set to a time within the next 24 hours; each session ends after an hour or as soon as the window closes; every use alerts all EDUCOM staff in the app and the owners and staff by email. It still has to set up two-step sign-in like any System Master.

## D-EDU-098 · 2026-12-22 · Moderation appeals, age ratings and plagiarism checks (C-EDU-056)
- Appeals: the author of a post, comment or listing the school hid (by a moderator, by three reports, or a rejected or taken-down listing) can appeal once, with a reason. School admins get a notification; anyone with feed or marketplace moderation decides on the new Moderation queue page. Restoring puts it back and tells the author; keeping it hidden needs a note, which the author gets. Nobody decides an appeal against their own content. One appeal per item, ever, to stop endless back-and-forth.
- Bulk actions on the queue: tick reported items and hide (with one reason shown to authors), restore, or dismiss the reports, up to 100 at a time, each audited as a single action.
- Age ratings: Everyone, 13+, 16+, 18+ on feed posts and marketplace listings. The age comes from the student's date of birth on the server; staff and parents count as adults. Lists are filtered in the database, and acting on an item above the student's age by its address answers "not found", so the item's existence isn't revealed. Students can't rate their own posts or listings above their own age.
- Plagiarism: every hand-in is compared with written answers by other students in the same school and subject from the last year (five-word runs; answers under 40 words aren't judged; flagged at 40% or more). Only teachers see it, as "possible copying", with the share and the other assignment; the other student's name shows only when they are in the teacher's class on that page. It is a prompt to check, never an automatic penalty. Nothing is sent outside EDUCOM.

## D-EDU-099 · 2026-12-22 · Approved providers, webhooks and the government access channel (C-EDU-057)
- Provider registry: EDUCOM staff approve an outside service with the API access it may ask for. A school admin connects it on Integrations, ticking only the access they want (never more than the service is approved for, or than the admin has themselves); EDUCOM makes a key for that service and school, shown once. The key works only while EDUCOM approves the service and the school stays connected: suspending a service stops every school's key and its webhooks at once and tells their admins; disconnecting stops the key and the service's webhooks.
- Webhooks: up to 10 HTTPS addresses per school, for four events (a student enrolled, a fee payment cleared, results published, an announcement posted). Messages hold record numbers, not personal details. Each is signed (EDUCOM-Signature: t=..., v1=HMAC-SHA256 of "t.body" with the endpoint's secret, shown once and stored sealed), never follows redirects, and connects only to public addresses, checked after the name lookup so a name can't point inside a network. Failed sends retry after 1, 5, 30, 120, 720 and 1440 minutes (the next event and the daily job send what's due); 20 failures in a row switch the address off and tell the admins. A service's addresses get only events its access covers.
- Government access channel: EDUCOM staff log every request from a ministry, regulator, police or court with the officer, reference and the law or order relied on. A different staff member decides; records about named students need a System Master. Two kinds only: counts of students by school, class level and gender, with groups under 5 shown as "<5"; or one school's student list with chosen fields (name, admission number, class, gender, date of birth). The school's admins are told and see it on Integrations unless a court order forbids it, which must be named. The file can be downloaded for 7 days after approval, by staff only, outside support sessions, and every download is logged.

## D-EDU-100 · 2026-12-22 · Web first: the Android app check doesn't hold back web releases
- The owner, 22 Dec 2026, in his words: "put it live, i remeber to have told you to focus on the web only for now". Web changes go live once the website checks (build, tests, Vercel preview) and the Windows, Mac and Linux app checks pass, with a database restore point first. A failing Android app check is noted in the change's record but doesn't block a web release. Android work waits until he turns to the mobile app.

## D-EDU-101 · 2026-12-22 · Chat presence and push notifications (C-EDU-058)
- Online means EDUCOM was open in the last two minutes (any page, through the bell). Typing shows for six seconds after a key press. Read receipts use the time a member last opened the chat. As in the big messaging apps, each person can hide their online status and their read receipts on My account, and then sees neither for others. Safeguarding readers and support sign-ins never update or see any of it.
- Push: the same notices as the bell, sent to devices that turned push on, with the title, a short body and the page only (chat notices never carry message text, which is encrypted anyway). Only the browsers' own push services (Google, Mozilla, Apple, Microsoft) are accepted, so EDUCOM can't be made to call other servers. Subscriptions the push service reports as gone are removed. It works once VAPID keys are set in Vercel; the mobile app's push is for when the owner turns to the app.

## D-EDU-102 · 2026-12-22 · To-dos and QR registers (C-EDU-059)
- To-dos are private to their owner. One can sit on a lesson from the owner's timetable this term (a teacher's lessons, or a student's class lessons), on an event they can see in the next 90 days, and/or on a date. They show in the timetable (lessons), the events calendar (dates and events) and a "My week" grid on the To-dos page, which is how students (who have no timetable page) see theirs. Links are checked when made; a link that was valid stays when the lesson or event later passes. Ticked to-dos are cleared 30 days after ticking. At most 300 open to-dos per person.
- QR register: a teacher (or HOD/admin) who may mark a class opens it for today, 5 to 120 minutes, with a late cut-off. The code is a link to `/attend/<register>.<window>.<signature>`, signed with a secret kept only on the server and changing every 20 seconds (the previous code still works, so 20 to 40 seconds each), so a photo sent around stops working. Only a signed-in student in that class can check in; a scan marks the daily register present or late with the note "QR check-in", marked by the teacher who opened it. Opening a new register for the class closes the old one. "Close and mark the rest absent" marks only students with no mark today, through the normal register, so the school's parent absence messages apply.
- Location check (optional): the teacher's device gives its position when the register opens; a scan counts only within the chosen distance (30 to 2000 m, default 150), allowing up to 100 m of the phone's stated inaccuracy, and a phone that can't place itself within 300 m is asked to try again. Refused scans from too far away are recorded (distance only, no coordinates) and shown to the teacher, who can still mark the student by hand. EDUCOM never stores the student's coordinates.

## D-EDU-103 · 2026-12-22 · The web app is built as a standalone product; other platforms wait
- The owner, 22 Dec 2026, in his words: "keep it mind that i told yout to build the web in a standalone format and neglect all other platforms for now". This widens D-EDU-100: the Android, Windows, Mac and Linux apps are set aside. No build time goes to them, web features don't wait on app versions of themselves, and a failing app check (desktop or mobile) is noted but never holds a web release. Web releases need the website checks (build, tests, Vercel preview) and a database restore point. The app workflows stay in the repository untouched for when he turns to them.
- D-EDU-103 amendment (22 Dec 2026, 13:58 UTC): the owner edited the message to say when the other platforms come back: "until all features have been build and have been understood to be fully functioning well". The Android, Windows, Mac and Linux apps stay set aside until every web feature is built and has been confirmed to work well.

## D-EDU-104 · 2026-12-22 · Every feature works through the developer API
- The owner, 22 Dec 2026, in his words: "as you are building the features, never neglect the api at any point or any any feature, infact check yourself and make sure every feature works well on the api, keyword "every feature"". From now on each new feature ships with its developer API methods (Connect RPC at /api/rpc and REST at /api/v1, from brain/proto/educom/v1/educom.proto), a scope for them, and API checks run with a real key, in the same change. Features already live are gone over one by one: each gets its API methods where it lacks them, checked with a key, and put live as usual. The coverage list (which features have API methods and were checked) is kept in TASKS.md and updated with each change.
- Limits that stay: the API acts as the person who made the key, with their role, scopes, kill switches and the records-per-hour cap; live video and sound, and anything that needs a person's own browser or phone (passkeys, a QR scan, the location check, a student's own check-in), stay in EDUCOM's pages, and the API covers their records and settings instead.

## D-EDU-105 · 2026-12-22 · Staff meetings, waiting rooms and breakout rooms (C-EDU-060)
- A staff meeting is an online class with the audience "staff": only school admins and heads of department call one, every staff member may join, speak and use their camera (screen sharing stays with the host), and students and parents never see it. Staff are told when it is scheduled and when it starts. After it ends the host sees who joined and for how long; there is no student register.
- Waiting room: set when scheduling or switched on and off inside the room. Newcomers wait and see nothing of the room until a host lets them in or turns them away (turned away counts as removed from that lesson). Anyone already let in goes straight back in after a dropped connection. Switching it off lets everyone in.
- Breakout rooms: a host shares everyone present (not hosts, not those waiting) at random into 2 to 20 rooms, never more rooms than people. Inside a room everyone may speak (students still send sound only, to save data), hears only their room, and has the room's own chat; the server refuses to pass on sound or video between rooms. Hosts see every room, can move anyone, visit any room, send a message to every room, and close all rooms, which brings everyone back and switches off microphones that only the room allowed. Someone who joins while rooms are open starts in the main room.
- API: the developer API now schedules, lists and cancels online classes and staff meetings, lists who attended, opens, reads and closes QR registers (including the current check-in link for a screen of the school's own), and reads and changes the key owner's to-dos, with scopes classes:read/write and todos:read/write. Live video, sound and the student's own scan stay in EDUCOM's pages.

## D-EDU-106 · 2026-12-22 · The API runs the screens' own code (C-EDU-061)
- So that a feature behaves the same on the API as on its screen, an API call runs as the key's owner through the same code: the interceptor sets the owner's context (runAsApiKey) after checking the key, and handlers either call the shared library function or run the screen's server action with the fields its form would send (bridge.ts), turning its message or error into the API's answer. Validation, permissions, moderation, campus limits, notifications, webhooks and audit entries are therefore identical. Every API write is also audited as api.<scope>.
- Where a screen doesn't hand back what it made, the API reads it back: by the page the screen moves to (admissions), by owner and creation time (assignments), or as the row that wasn't there before (books and loans, which have no creation time).
- Left to the app on purpose: students handing in work (students can't make keys), rubric marking, enrolling an applicant (the enrolment wizard), reservations by borrowers, answering sign-in approvals.

## D-EDU-107 · 2026-12-22 · Every API scope that isn't a read is a write (C-EDU-063)
- Before: only scopes ending in `:write` were audited and refused for read-only schools, so `events:rsvp` (C-EDU-061) slipped through both. Now any scope not ending in `:read` counts as a write: audited, and refused while a school is read-only. New write scopes `grades:publish` and `reports:send` are covered by the same rule.
- Mark sheets, exams and report cards keep the screens' rules exactly (D-EDU-106): marks already published are skipped by a save and change only through a correction with a reason; an exam goes back to draft only before anyone starts; results release only after the window closes and every short answer is marked.

## D-EDU-108 · 2026-12-22 · What stays off the developer API for now (C-EDU-064)
- Money steps stay on the screens until he decides (question put on the task 22 Dec): marketplace buying, confirming receipt, cancelling and dispute refunds, wallet top-up confirmations and parent purchase approvals, payroll run approvals, paying EDUCOM invoices and SMS credit. Keys can still read listings and orders.
- Off the API either way, because a leaked key must never be able to take over accounts or reach child-protection records: password resets, email changes, roles and role assignment, API keys, webhooks and provider connections, and safeguarding case notes.
- Chat messages are end-to-end encrypted, so the API can only ever give conversation details, never message text.
- D-EDU-108 amendment (22 Dec, about 5:56 PM Kampala): he answered the task's question with "Allow money on the API". Money steps (marketplace buying, confirming, cancelling and dispute decisions, wallet top-ups and purchase approvals, payroll approvals, paying EDUCOM invoices and SMS credit) are to be added to the API, each logged against the key. Account security (password resets, email changes, roles, API keys, webhooks and provider connections) and safeguarding case notes stay off the API.

## D-EDU-109 · 2026-12-22 · A shared question bank per subject (C-EDU-068)
- One bank per school and subject, shared by everyone who teaches or heads that subject (admins see all). A question may be tied to a class level or left for any level, and may carry a topic.
- The same question is kept once per subject (compared without case, spacing or end punctuation). Adding to an exam copies the question, so editing or removing it in the bank never changes an exam already set; "times used" counts copies.
- Only the teacher who added a question, the head of department or an admin removes it. Questions go through the school's word filter like exam questions.

## D-EDU-110 · 2026-12-22 · How predicted scores work (C-EDU-069)
- A learner's next-term score in a subject is halfway between their latest published total and where the best-fitting straight line through their last four published totals points. One term repeats itself and is marked low confidence; two is medium; three or more is high. Results stay within 0 to 100.
- Below the school's pass mark is "below the pass mark"; within 5 marks above it is "close to the pass mark". Only published results count, so drafts and corrections in progress never move a prediction.
- Teaching insights show this term's average counting marks entered but not yet published (and say how many aren't published), last term's published average, hand-in for assignments due in the last 30 days, and what is waiting to be marked. Teachers see the classes and subjects they teach; heads and admins choose a class.

## D-EDU-111 · 2026-12-22 · Setup checklist, help centre and usage analytics (C-EDU-070)
- The setup checklist shows on the dashboard of anyone who manages settings, with ten steps that tick themselves from the school's own data (contact details, an active year, classes, subjects, staff, who teaches what, students, guardians, fees, timetable). Admins can hide it; Settings offers to bring it back. Nothing is stored but when it was hidden and by whom.
- The help centre is a set of short guides written for EDUCOM's screens, kept in the code (no uploads, no outside service). Families see the family guides and shared ones; staff see staff guides; admin guides only for those who manage settings. Search needs every word.
- Usage analytics count people with a sign-in session in the period by role (support sign-ins left out) and saved changes from the audit log by part of EDUCOM, so no new tracking is added.

## D-EDU-112 · 2026-12-22 · Follows, shares and trending topics in the community feed (C-EDU-071)
- Following is private: only the follower sees whom they follow. There is no followers list and nobody is told, so following can't be used to signal or pressure anyone, children above all. Admins can still see follows in the audit log for safeguarding. You can follow only people in your own school, at most 100 a day.
- A share is a post that points at the original (a share of a share points at the original too), with an optional note that goes through the content filter. Nobody can share their own post or share the same post twice. A share takes the oldest age group of the share, the post shared and the original, so it is never shown to anyone the original was kept from. When the original is hidden or removed, the share says so and can't be shared further. Shares count toward the 10 posts an hour.
- Trending topics are hashtags from the last 7 days, counted only from posts the viewer could see, ranked by how many different people used them so one person repeating a tag can't push it up. Tags are stored with each post (and filled in for older posts by migration 0054) so trending and topic filters don't scan text.

## D-EDU-113 · 2026-12-22 · A professional network for staff across EDUCOM schools (C-EDU-072)
- Only people with a staff role somewhere (institution admin, head of department, staff) can open the network or appear in it; students and parents never see it, so children can't be reached through it. A profile belongs to the person, not one school, and shows the schools where they work as staff.
- Profiles aren't listed until the person ticks it, and listing needs a headline. Profiles hold no phone number or email address; the content filter hides contact details in the headline, about text and request notes, as it does on the feed.
- Connections need a request and an answer. You must be listed to ask (so the other person can see who is asking), at most 20 requests a day. After a decline the same person can't ask again, but the one who declined can ask later. Either side can remove a connection. There is no messaging between schools yet; that would need its own safeguarding rules.

## D-EDU-114 · 2026-12-22 · Seller tiers and digital items in the marketplace (C-EDU-073)
- Every seller has a tier in each school, worked out from their own record there rather than set by hand: New (fewer than 3 settled sales), Trusted (3 or more, at most 10% of orders refunded to buyers after a dispute), Top (20 or more, at most 5%), and Under watch (2 or more disputes decided for the buyer in the last 90 days). Tiers cap how many listings a seller can have up at once (5, 20, 50, and 3 under watch). A seller under watch has every new listing checked by the school before it goes live. Students' listings are still always checked, whatever their tier.
- Buyers see New, Trusted and Top seller badges. A seller under watch shows no badge to buyers (their listings are already checked first, and a public mark would shame a child); the seller and the school's market managers see "Under watch". The API follows the same rule: sellerTier is empty for others.
- A digital item is text the seller writes into the listing (notes, past-paper answers), up to 20,000 characters, not a file, because the system takes no uploads. It needs a tick that it's the seller's own work and goes through the content filter. Tutoring can't be digital. Stock is not counted. A buyer can hold one active purchase of each digital item.
- The content is shown only to the seller, the school's market managers, and a buyer whose payment went through (held, delivered, settled or in dispute). Paying (or a parent approving) marks it delivered at once, so the usual 48 hours to raise a problem starts then and the seller is paid after that, as for handed-over goods.

## D-EDU-115 · 2026-12-22 · Promoted listings (C-EDU-074)
- Off by default. A market manager sets the price (UGX 500 to 100,000, or 0 to switch off) and how many days a promotion lasts (1 to 30); it is stored in the school's settings.
- Only the seller can promote, only a live listing, and only adults: students under 18 can't pay for promotion, so children aren't pushed to spend on adverts. At most 6 listings promoted at once per school so promotion stays useful and the page isn't all adverts; a per-school lock stops two promotions taking the last place at once.
- The price is paid from the seller's wallet to the platform fees account in one balanced ledger entry (category fee). No refund if the listing sells or is removed early; the screen and API say what it costs before the press.
- Promoted listings show first with a Promoted badge until the end time, on the screen and in the API's listing order; afterwards they drop back into the normal order on their own.

## D-EDU-116 · 2026-12-22 · Appeals against marketplace dispute decisions (C-EDU-075)
- A manager's dispute decision no longer moves money at once. The order waits as decided for 72 hours; if nobody appeals, the refund or payment happens when the marketplace is next opened (the same sweep that confirms hand-overs). This changes C-EDU-067's immediate refund/payment on ResolveDispute, on the screen and the API.
- Only the side the decision went against can appeal, once, within the 72 hours, with a reason of at least 10 characters that goes through the content filter.
- The appeal is decided by a market manager other than the one who made the first decision and not a party to the order. They keep or overturn the first decision with a recorded reason; then the money moves. If nobody decides within 7 days the first decision stands, so money is never held forever in a school with only one manager.
- Seller tiers count only buyer wins that stood: an order overturned on appeal for the seller no longer counts against them.
- A seller who didn't answer a dispute within 48 hours still loses at once with no appeal (no decision was made by a person).

## D-EDU-117 · 2026-12-22 · Selling across EDUCOM schools (C-EDU-076)
- Off by default. A school's market manager joins or leaves; both the seller's and the buyer's school must have joined for a sale. Leaving stops new orders both ways at once; orders already paid carry on.
- Only digital items by adults travel (nothing can be handed over between schools, and children only sell inside their own school). The seller ticks "offer to other schools" per listing and can turn it off. Listings still pass the seller's school's checks and content filter; age ratings still apply to buyers.
- The order belongs to the seller's school: that school's staff decide disputes and appeals, its sweep carries out decisions, and its tiers count the sale. The purchase records the buyer's school (buyer_school_id) so the buyer sees and acts on it from their own school, and their parent can approve it. Managers of the buyer's school don't see or act on the order (they have no say over the other school's listing); this can be widened later.
- Each side sees only what it needs: buyers see the seller's name and school; the seller sees "a buyer at <school>", not a child's name. Wallets are one per person already, so the money path is unchanged.

## D-EDU-118 · 2026-12-22 · Seller libraries: creator, department and institutional subscriptions (C-EDU-077)
- An adult seller can open a library: a monthly price (UGX 500 to 500,000) gives 30 days of every live digital item they sell in the school, and an optional per-person price lets a department or the whole school subscribe. Students under 18 can't run or buy a library (they buy items one at a time, where parents' limits apply).
- Who pays for a group: a head of department for staff and heads in their department, the school administrator for every member of the school. The price is the per-person price times the people covered on the day; the screen and API carry the price the payer saw, and a changed price is refused rather than charged.
- Each month is paid at once from the payer's wallet: the seller gets it less the 5% fee, which goes to platform fees. No escrow, since access starts straight away, and no refunds for a month already started; this is said before the press. A month never renews by itself; paying again adds the next 30 days after the current ones.
- The seller and the school's market managers always see the items. Closing a library stops new months; months already paid carry on. Libraries are inside one school for now; selling across schools stays per item (D-EDU-117).
- Course subscriptions (drip lessons) and API subscriptions come next as their own changes.

## D-EDU-119 · 2026-12-22 · Courses: self-paced, drip and cohort (C-EDU-078)
- An adult (staff or 18+) writes a course: a title, a description, a price (0 for free, else UGX 500 to 500,000), an age rating and how lessons open: self-paced (all at once), drip (one every 1 to 30 days after the learner joins) or cohort (from a fixed future start date, one every so many days, for everyone). Lessons are text up to 20,000 characters, through the content filter, at most 100. A course stays a draft until the creator publishes it with at least one lesson.
- Joining is paid once, at once, from the payer's wallet; the creator gets it less the 5% fee. No refunds, said before the press. A learner joins themselves, or a parent joins their child (and pays). Children's own spending limits apply: under 13 can't pay alone, and anything above the parent's approval limit has to be joined by the parent.
- A market manager can join a whole class (the active year's learners with a sign-in, not already in, whose age the course suits), paying the price for each from their own wallet; the total shown is checked before charging. This is the institutional and course subscription in one.
- Lesson text shows only once joined and the lesson's date has come; the creator and market managers see every lesson. A cohort can't be joined after it starts. Closing a course (creator or a market manager) stops new learners; people who joined keep their lessons.

## D-EDU-120 · 2026-12-22 · API subscriptions: daily call limits by plan (C-EDU-079)
- Every call a school's API keys make (once the key and scope are checked) counts against the school's daily limit, by Kampala calendar day. Plans: Free (5,000 a day), Developer (50,000) and Business (500,000). The per-key limit of 120 a minute stays as it was. Over the limit, calls get 429 daily_limit with when the count starts again.
- A System Master sets each plan's daily calls and the monthly price on the platform billing page. A paid plan with price 0 is not for sale, and both paid plans start at 0: prices are the owner's to set, like plan prices and SMS credits. VAT follows the plan VAT setting.
- A school's administrator buys 30 days of a paid plan the same way as SMS credits: mobile money (once EDUCOM's account is connected) or bank transfer confirmed by EDUCOM staff. Buying the same plan again runs on from the current end; a different plan starts at once and replaces the rest of the old one (said on the screen). One order can wait at a time and a bank order can be cancelled.
- Before go-live this caps every school at 5,000 API calls a day unless EDUCOM changes the Free limit; no live school uses the API at that volume yet.

## D-EDU-121 · 2026-12-22 · Multiple currencies: one currency per school, set by its country (C-EDU-080)
- A school keeps all its money in one currency, its country's: Uganda UGX, Kenya KES, Tanzania TZS, Rwanda RWF, Burundi BIF, South Sudan SSP. It is chosen when EDUCOM adds the school and can change only until the first fee item, invoice, payment, top-up, expense, payroll run or price is recorded, because changing it later would make every old amount wrong. School money is never converted.
- Mobile money prompts go in the school's currency to numbers in its country. Real prompts still need the country cleared for payments (existing clearance), so outside Uganda they stay sandbox until EDUCOM clears that country.
- Uganda's PAYE, NSSF and URA wording apply only to Ugandan schools. Elsewhere payslips leave PAYE and NSSF off and the school adds its own deductions. Curriculum, national exams and the student import's phone check stay Ugandan for now (said on the settings screen).
- EDUCOM's own billing (plans, SMS credits, API plans) stays in UGX.
- Reference rates (UGX for one unit) are set by a System Master and used only for EDUCOM-wide checks: money-laundering limits, which stay in UGX. Money in a currency with no rate is left out of those checks and the run says how many. EDUCOM-wide totals of school money are shown per currency, never added across currencies.
- Selling across schools only between schools with the same currency, since wallets hold the school's currency.
- API: any key with school:read can list countries, currencies and rates; settings:write can change the country while no money is recorded. Saving rates stays on the platform screen for System Masters, like plan and API plan prices.

## D-EDU-122 · 2026-12-22 · Learning lab games from the question bank (C-EDU-081)
- Games use the school's question bank (C-EDU-068): only multiple-choice questions with a right answer among two or more options. A game copies its questions when it is made, so later bank edits don't change it. Right answers stay on the server until the teacher shows them (live) or the student has answered (practice).
- Live games: a teacher who teaches the class and subject (or the subject, for "any class") opens a game of 3 to 20 questions at 10 to 60 seconds each. Students join with a six-digit code shown on the teacher's screen; a game for a class takes only that class's students. Teachers and admins don't play. The teacher starts, shows each answer, moves on and can end early; the code stops working when the game ends. A right answer scores 1,000 at once falling to 500 at the buzzer; a wrong one nothing; answers up to 1.5 seconds after the timer still count (slow phones).
- Practice: a student plays up to ten questions from the bank for their class level, sees the answer after each, scores 100 a right answer, no timer.
- Players are shown by their name in the school; there is no free-text nickname, so nothing to moderate.
- The live screen asks the server every 1.5 seconds (no sockets on the hosting), so a question can appear up to 1.5 seconds late on a phone; the 1.5-second grace covers it.
- API: GameService with lab:read and lab:write, the same rules as the screens.

## D-EDU-123 · 2026-12-22 · Science simulations and simulation activities (C-EDU-082)
- Six built-in simulations: simple pendulum, projectile motion, two resistors (series or parallel), waves, ideal gas and thin lenses. Each uses the simple model taught in school, stated on its page (no air resistance, small swings, ideal gas, thin lens with real-is-positive signs). The same pure functions draw the screen and answer the API, so results match.
- Settings are kept within each slider's range; out-of-range values are brought into range rather than refused.
- A teacher of the class and subject sets a simulation for a class with the settings on their screen and a question; students of that class open it with those settings, may change them, and answer in words (up to 2,000 characters, screened like other student writing). They can change their answer until the due date or until the teacher closes it. The teacher sees every answer with the settings the student ended on and can reply; a student sees only their own answer and reply.
- No new sims can be uploaded (no uploads for now); more are added in code.

## D-EDU-124 · 2026-12-22 · 3D charts, 3D models and AR readiness (C-EDU-083)
- three.js (npm package three 0.180, MIT) draws the 3D views. It loads only on the 3D screens, after the page is up, so other pages don't carry it.
- Results in 3D: average published mark per class and subject for a term, within the person's grading scope (teachers their classes and subjects, heads of department their department, admins all), as a bar chart you can turn and zoom, with the same figures in a table under it for screen readers and printing.
- 3D models: seven molecules and lattices (water, carbon dioxide, methane, ammonia, nitrogen, ethanol, sodium chloride) with textbook bond lengths and angles, as data in code (no uploads).
- AR readiness: the 3D screen checks the device for WebGL and browser AR and VR (WebXR). Where browser AR is supported (for example Chrome on many Android phones), a button places the model about 60 cm in front of the viewer at 1 Å = 5 cm. Elsewhere the 3D view works and the screen says AR isn't available on that device. No app store app is needed.
- API: InsightsService GetResultsCube (insights:read) and SimService ListModels (lab:read).
- D-EDU-124 amendment (same day, before merge): drawn with Babylon.js (@babylonjs/core, already used by the campus view) instead of adding three.js, so EDUCOM keeps one 3D library. AR uses Babylon's WebXR experience in immersive-ar mode; the rest of the decision stands.

## D-EDU-125 · 2026-12-22 · Office suite: documents, spreadsheets and slides (C-EDU-084)
- One "Office" area for staff and students (anyone who teaches, studies or has a staff self-service page). Parents don't get it.
- Three kinds of file, all stored as structured text in the database (no uploads): documents (simple formatting written as Markdown-style text and shown safely, raw HTML never runs), spreadsheets (up to 200 rows and 26 columns, with formulas: + - * / ^, &, comparisons, SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, ROUND, ABS, IF, AND, OR, NOT, CONCAT, LEN, UPPER, LOWER, ranges like A1:B5; errors show as #DIV/0!, #REF!, #CYCLE!, #NAME?, #VALUE!), and slide decks (title, points and notes per slide, with a full-screen presenter).
- Sharing: the owner can share with one person in the same school (read or edit) or, for teachers, with a whole class they can see. Students can share with one person only. Only the owner can share, unshare, restore or bin.
- Saving checks the version the editor opened; if someone else saved in between, the save is refused and asks them to reload, so no one silently overwrites another person's work.
- The last 20 versions are kept and any can be restored (restoring makes a new version).
- Everything saved is screened like other writing: rude words are masked and threats are blocked (and recorded for safeguarding where it is a student).
- Spreadsheet export to CSV is done in the browser; text that starts like a formula gets a leading apostrophe so it can't run in Excel.
- API: OfficeService (office:read, office:write): list, get, create, save, share, unshare, versions, restore, bin, and a formula check that works out a grid without saving it.

## D-EDU-126 · 2026-12-22 · Code environment and design tool in Office (C-EDU-085)
- Two more kinds of Office file, using the same sharing, version checks, 20 kept versions and screening as documents.
- Code: a small web page (HTML, CSS and JavaScript) or plain JavaScript. It runs only in the reader's own browser when they press Run, inside an iframe with sandbox="allow-scripts" (no same origin, so no EDUCOM cookies, storage or session) and a Content Security Policy that blocks every network request and form. Console output comes back by postMessage, accepted only from that iframe and with a one-off token. Code is never run on EDUCOM's servers. A file shared by someone else shows who wrote it and that it only runs when pressed. Python and other languages are not offered for now (they would need a large interpreter loaded from outside EDUCOM).
- Design: shapes (rectangle, circle or ellipse, line, text) on a canvas with presets (A4 portrait and landscape, 16:9 slide, square social post, certificate), colours as #rrggbb only, up to 300 shapes, drag to move, arrow keys to nudge, layers, copy, and download as SVG or PNG made in the browser. No pictures can be uploaded.
- API: OfficeService takes kind code and design; a new ExportFile gives any Office file in a ready format (document as safe HTML, spreadsheet as CSV with formulas worked out, slides as a Markdown outline, design as SVG, code as the sandboxed page).

## D-EDU-127 · 2026-12-22 · School website builder and schools' own domains (C-EDU-086)
- School admins (settings.manage) build public pages from blocks: banner, text (the same safe Markdown as Office documents), a row of up to 6 cards, button, contact details and a line. Up to 30 pages of 40 blocks. No pictures or files can be uploaded.
- Pages start as drafts; published pages show at /sites/<school code>/<page> (the page at address "home" is the front page). Only the school's name, motto, address, phone and email appear, never anything about students or staff. Links can only go to another page of the site or start with https://, mailto: or tel:.
- Words are screened like other writing (rude words masked, threats blocked). Saves are version-checked.
- Own domain: the school types it; EDUCOM's own addresses are refused and a domain can belong to one school only. The school adds a TXT record (_educom.<domain> = educom-verify=<token>) to prove it owns the domain and a CNAME (or an A record for a bare domain) pointing at EDUCOM's host. Pressing Check looks the TXT record up. Once it matches, EDUCOM adds the domain to its host automatically if a host key is set (VERCEL_API_TOKEN, VERCEL_PROJECT_ID, optional VERCEL_TEAM_ID); otherwise it shows on a "School domains" page for EDUCOM staff to add and mark connected.
- src/proxy.ts sends requests for any host that isn't EDUCOM's own (educom.alfinega.com, *.vercel.app, localhost) to that school's website; on a school's domain only website pages exist (the app, sign-in and dashboard are not there), while static files and the API pass through.
- API: SiteService (site:read, site:write) with REST /website/pages... and /website/domain....

## D-EDU-128 · 2026-12-22 · Other languages and right-to-left scripts (C-EDU-087)
- EDUCOM's screens can be shown in English, Kiswahili, French, Luganda and Arabic (right to left). This first step translates the menus and the app's frame (sidebar, sign-out, theme and language controls, school switcher, read-only notice); page contents are still English, and a line under the top bar says so in the chosen language.
- English is the source. The other languages are EDUCOM's drafts and need checking by native speakers, Luganda most of all. EDUCOM staff correct any line on a Translations page; corrections are kept in platform_settings "i18n" and win over the drafts; an empty box goes back to the draft.
- The choice is saved on the person's account (users.language) and on the device (cookie). A device without the cookie picks up the account's choice. Until someone chooses, everything is English, even if the browser asks for another language, so English pages are never wrapped in a right-to-left frame by accident.
- Right to left: the page gets dir="rtl"; the sidebar, its border and the drawer use start/end sides so they flip.
- API: LanguageService ListLanguages (school:read; with words_for, EDUCOM's words in that language) and SetMyLanguage (new scope language:write).

## D-EDU-129 · 2026-12-22 · School mail inside EDUCOM (C-EDU-089)
- Mail between people in the same school, inside EDUCOM: Inbox, Sent, Drafts, Archive and Bin; subject, To and Cc; replies and forwards kept as one conversation; search; mark unread; delete for yourself only.
- Who may write to whom is exactly chat's rule (community-rules canStartChat): staff with staff, teachers and heads of department with the students and parents of classes they teach, students with classmates, and the school's admins with everyone. Teachers (and admins) can write to a whole class's students or parents; it expands to the people when sent, each checked against the same rule. Up to 200 people a message; for a whole school, Announcements.
- Bodies are sealed at rest like chat messages. Subject and text are screened when sent (rude words masked, threats blocked; with a student involved, the minor setting applies and safeguarding records follow the usual moderation path). Drafts aren't screened until sent.
- Mail doesn't leave EDUCOM. Each recipient gets an in-app notification with the subject only; nothing goes to outside email addresses.
- API: MailService (mail:read, mail:write) with REST /mail....

## D-EDU-130 · 2026-12-22 · Video lessons from links (C-EDU-090)
- Teachers share video lessons with the classes they teach; school admins can share with any class or the whole school. Students see their class's videos, parents their children's; staff who teach can see all of the school's videos. Only the teacher who added a video, or an admin, changes or deletes it. A video can be hidden from students without deleting it.
- No uploads (standing rule). A video is a link: YouTube (played from the privacy-enhanced youtube-nocookie.com), Vimeo (with do-not-track), or a direct https link to an .mp4 or .webm file. Anything else is refused, including http links and look-alike hosts.
- Watch tracking: progress only goes up and counts as watched at 90%, or when the viewer presses "I've watched it". The player reads progress from the video element for files and from the YouTube and Vimeo players' own postMessage events, so no outside script is loaded into EDUCOM. Teachers see each student in the video's classes with their progress.
- Titles and descriptions are screened like other school text (rude words masked, threats blocked).
- Class lists follow chat's rule (every class for admins, the classes they teach for staff), the same as mail.
- API: VideoService with scopes video:read, video:write, video:watch; REST /videos....

## D-EDU-131 · 2026-12-22 · AI workspace, built switched off (C-EDU-091)
- Three modes: an assistant, writing help (improve, simplify, proofread, summarise, make formal) and a tutor that explains step by step and checks understanding instead of handing over answers. It can't see school records or act in EDUCOM, and says so.
- Provider: Anthropic's Claude API through the official TypeScript SDK (@anthropic-ai/sdk), model claude-opus-5-6 unless a System Master sets another model name, effort medium, with Anthropic's server-side fallback (fallbacks "default") so a declined request can be answered by a fallback model; if the whole chain declines, the person sees a polite message. The founder hasn't chosen a provider yet (R-EDU earlier lists it as his decision); this is the default until he does. Claude Opus 5.6 needs Anthropic's 30-day data retention.
- Three switches, all off by default: EDUCOM needs ANTHROPIC_API_KEY in the server settings; a System Master turns it on for EDUCOM (/platform/ai); each school turns it on for staff, students and/or parents and sets a per-person limit of questions in 24 hours (default 30, at most 500). The usual kill switch (feature "ai") also stops it.
- Privacy and safety: what people type goes to a service outside Uganda, so a student whose record says cross-border storage is not agreed can't use it (both demo students have it not agreed). Text is screened before it is sent (rude words masked, threats blocked and logged like other text, with the minor setting for students); replies are screened before they are shown (masked, or held back). For students under 18 the instructions keep everything age-appropriate and point to a trusted adult on safety worries; for students' writing it explains changes and doesn't write new assignment content. Conversations belong to one person, are sealed at rest and can be deleted; the daily limit is counted from the audit log so deleting conversations doesn't reset it. Each question is audited with the model and token counts.
- API: AiService with scopes ai:use (the key owner's own questions and conversations) and ai:settings (school admins); the EDUCOM-wide switch stays off the API.

## D-EDU-132 · 2026-12-22 · Attendance from biometric devices (C-EDU-092)
- Fingerprints, faces and card data stay on the device. EDUCOM receives only the person's number as set on the device (a student's admission number or student number, a staff member's staff number), the time and the direction. Nothing biometric is stored or sent.
- Vendor-neutral: a device, or a small connector program beside it, sends readings to POST /api/devices/punches with the device's own token (edd_…, shown once, kept only as a hash) as JSON. Most devices (ZKTeco and similar) can do this through a connector; the founder's device choice decides whether one is needed. Up to 500 readings a call; each reading counts once (same device, number and time), so resending is safe. Times need a zone; readings more than 5 minutes in the future or older than 7 days are refused.
- The first arrival on a school day inside the active school year marks the student or staff member present, or late after the device's late time (Kampala time). It never changes a mark already made by a teacher, a QR check-in or an earlier reading. Leaving readings are recorded only. A device can be for students, staff or both.
- School admins add, change, switch off, re-token and remove devices on Attendance devices; the readings list shows what each reading did. Built switched off in the sense that nothing happens until a school adds a device; the kill switch "devices" stops it.
- API: DeviceService (devices:read, devices:write) lists devices and readings and changes or removes devices; adding a device and making tokens stay off the API, like API keys (D-EDU-108).

## D-EDU-133 · 2026-12-23 · Language switcher on every navbar (C-EDU-093)
- The founder asked for the language switcher on the navbars so a change applies across the whole system and the websites. One switcher (globe and language list: English, Kiswahili, Français, Luganda, العربية) now sits in the top bar of every signed-in screen (moved there from the sidebar), on My account, in the public website's header on every page (desktop and phone), and in the header of every school website built with EDUCOM, on EDUCOM's address and on a school's own domain. The extra picker under the sign-in form was removed because the header now has one.
- The choice is kept on the device (the educom-lang cookie, for that address) and, when signed in, on the account. Signed in, the account's language wins: chosen on another device or through the API, the next page follows it. Visitors keep their device choice. Arabic switches the whole page to right to left.
- What changes language: the app's menus, frame, sign-in and portal (as before), plus now the public website's header, phone menu, footer and the whole home page, and the frame of school websites (the contact heading and footer). A school's own page text stays as the school wrote it, and the other public pages' bodies (features, pricing, download, developers, contact) are still English: told to the founder, offered next.
- API unchanged in shape and already covered: GET /languages gives my_language; POST /me/language sets it (language:write). No database change.

## D-EDU-134 · 2026-12-23 · Public page bodies translated (C-EDU-094)
- The founder chose "Translate the pages" after C-EDU-093. The bodies of the features, pricing, download, developers, book-a-demo and contact-us pages now follow the language switcher in Swahili, French, Luganda and Arabic, including page titles and descriptions for search and tabs, example cards on the features page, form labels and the topic and role lists.
- Form choices keep their English value when sent (role, enquiry topic), so the server, the reply wording and reports are unchanged; only the label shown is translated.
- Left in English on purpose: names, figures and code samples; the API reference (/docs/api) and the scope descriptions on the developers page fall back to English until drafts are added (they are technical and follow the API's own words); the confirmation or error text shown after sending a form is still English.
- Lines with a value put in use "%s" (for example "Version %s"). Drafts, to be checked by native speakers; EDUCOM staff can correct any line on the Translations page. No database change.

## D-EDU-135 · 2026-12-23 · Navbar fits in every language (C-EDU-095)
- The founder sent a screenshot of /download in Luganda at about 1366px: the menu ran under the logo and labels broke onto two lines. He then asked to remove the width limit, header only ("Header only"), and to push it live using the plugin.
- Headers (public site, signed-in top bar, school websites) now span the full screen width with side padding; page bodies keep their max width. Menu labels never wrap. The public header measures real widths: when tight, the theme switch leaves the header first (it is always in the footer and the phone menu), and only if the menu still does not fit does the menu button take over. Phones (under 768px) always use the menu button.
- The language picker is now compact everywhere: a globe and the short code (EN, SW, FR, LG, AR); the list still shows full names. Download file labels and theme names are translated. No database or API change.

## D-EDU-136 · 2026-12-23 · Translate the whole app in batches (C-EDU-096)
- The founder showed the sign-in page's side panel and passkey box still in English after choosing French, and said the pages inside the system were still in English (dashboard and finance reports in French). Asked for: the whole signed-in app, every page body, table header, button, empty state, message and form label, with dates and numbers per language, and readable names for recorded actions; in batches by most-used area, one release per batch, with the "some words are still in English" note kept until a language is complete.
- Approach: an automatic pass marks English text in pages for translation; a test fails if any marked line in the app has no drafts, so nothing marked can ship untranslated. Browser components get only the lines they use. Recorded actions keep their codes in the database and API; screens show a plain name in the reader's language (the code stays in the hover title).
- Batches: 1 sign-in, account, dashboard, finance reports, audit log (this change); 2 students, admissions, attendance; 3 marks, exams, report cards; 4 fees, payments, wallet, payroll; 5 staff, HR and the rest. Deliberately left in English for now: the API reference and scope descriptions, emailed messages, and data typed by schools (names, class and term names, role names). No database or API change.

## D-EDU-137 · 2026-12-23 · Messages with values, stored words and dates (C-EDU-097)
- Messages that carry a name or number ("That stream is full (40)...") are matched by their English shape against lines with "%s" and filled in the reader's language; only lines with enough fixed words take part, so short lines cannot swallow other messages. Where a message builds plurals by adding "s", the code now has a line for one and a line for many.
- Stored words (status, day or boarding, admissions stages, attendance marks, device results) stay English in the database and API; screens show a translated name. Dates on these pages follow the reader's language. Data that schools type (names, class and term names, places) is not translated.
## D-EDU-138 · 2026-12-23 · Plurals and default remarks (C-EDU-098)
- Messages that changed with a plural ending ("%s day%s left") are written as two messages, one for one item and one for several, because the "s" trick does not work in the other four languages.
- Grade remarks are shown translated only when they match EDUCOM's default scale words; a school's own remark text is school data and is shown as typed.
- D-EDU-139 (2026-12-23): the signed-in app's "some words are still in English" note is removed because every screen's own text now has Swahili, French, Luganda and Arabic (untranslated-keys check at 0, Arabic sweep of 100 pages shows only school data in English). Downloads (PDF, Excel), emails and SMS stay English for now and are named as such in reports, not on every page. Translations are drafts until native speakers check them; corrections go through Platform > Translations.
## D-EDU-140 · 2026-12-23 · How printed and sent things pick a language (C-EDU-103)
- A download (PDF, later Excel/CSV) follows the language of the person downloading it. Anything sent to someone (email, SMS, notification) follows the recipient's saved language on their EDUCOM account, else English; schools have no default language setting yet.
- Arabic PDFs get a bundled open-licence font and the Unicode bidirectional algorithm (bidi-js) rather than hand-made word placement, because report cards mix Arabic labels with Latin names, codes and numbers.
- School data (names, subjects, remarks a school typed, class and term names) stays as typed in every language.
## D-EDU-141 · 2026-12-23 · Which downloads are translated (C-EDU-104)
- Translated: downloads meant for people at the school to read (finance report, statements and debtors, audit log). Kept English: files in a format another body or program expects (UNEB, URA, VAT, bank payment files, government releases), files EDUCOM reads back (import templates, curriculum sheet), and the whole-school records copy, whose headings act as column names for other systems.
## D-EDU-142 · 2026-12-23 · MCP server shape (C-EDU-106)
- Remote MCP inside the web app at /api/mcp, stateless Streamable HTTP, authenticated with the existing EDUCOM API keys as a Bearer token. No new permission system: every tool is an API method and runs through the API's own key check, scopes, limits and audit, so MCP can never do more than the API (and everything kept off the API stays off MCP).
- Tools are generated from the .proto, one per method, so parity with the API is automatic and a test fails if it ever drifts. tools/list is public like the OpenAPI file; every call needs a key.
- No OAuth sign-in yet, so claude.ai and ChatGPT custom connectors can't connect; Claude Code, Cursor, Claude Desktop (via mcp-remote) and other header-capable clients can. Adding OAuth is a later step if he wants those.
## D-EDU-143 · 2026-12-23 · Claude-only OAuth sign-in for the MCP server (C-EDU-107)
- Owner's words: "limit to claude ai only". Registration and the authorise step accept only https return addresses on claude.ai or claude.com. Other AI apps use API keys.
- Stateless design (signed client ids, requests and codes; single-use codes via rate_limits) instead of OAuth tables, so no migration and nothing to clean up; the access token is a normal 90-day API key so revoking works where admins already manage keys.
- Any signed-in school user may connect Claude, limited to scopes their role allows; Claude then acts as them. Money scopes additionally need settings.manage. No refresh tokens: after 90 days Claude signs in again (the MCP server's 401 triggers it).
- Supersedes the "No OAuth sign-in yet" line of D-EDU-142.
## D-EDU-144 · 2026-12-23 · No `dark:` classes; themes come from CSS variables (C-EDU-108)
- EDUCOM's themes swap colour variables under [data-theme]; Tailwind's `dark:` variant follows the OS instead, so it must not be used in the app. Write the light colour only (bg-amber-50, bg-stone-100) and let the theme flip it. School websites stay light.
## D-EDU-145 · 2026-12-25 · How the chat filter reads marks, and what was left alone (C-EDU-109)
- Read a word every likely way rather than drop marks: dropping them would let "sh!t" through, and reading them only as letters let "shit!" through.
- Run-together phrases count only from 6 letters up, so names and initials ("Godie", "K.Y.S.") don't trip it. A phrase or word split by a space ("fu ck"), starred by its writer ("f*ck") or written with look-alike letters from another alphabet is still not caught: catching those would stop ordinary messages.
- Class link: only the receiving side was changed. Closing a sent microphone or screen works against Cloudflare as it is. If EDUCOM ever closes the camera's place too, end it with stop() and not "inactive": the Innovation Club found that a browser refuses the answer for a camera sent in two sizes.

## D-EDU-146 · 2026-12-27 · Baseline security headers, but no content-CSP yet (C-EDU-110)
- Set the four low-risk headers (nosniff, Referrer-Policy, HSTS, X-Frame-Options) globally in next.config, because they can't break the app and they close clickjacking and downgrade/sniffing gaps.
- X-Frame-Options is SAMEORIGIN, not DENY, so the app can still frame its own pages (school-site preview, the code sandbox). /oauth stays DENY.
- Held back a full Content-Security-Policy on purpose: with inline scripts, Babylon, live-class media and embeds, a wrong CSP would break the live site, so it is its own tested task after launch.
- No Permissions-Policy yet either: online classes need camera and microphone and QR attendance needs location, so a wrong policy would break them. Same follow-up.

## D-EDU-147 · 2026-12-27 · How the CSP was rolled out (C-EDU-111)
- Enforce only what's provably safe without a browser; report-only the rest. A live site five days from launch must not get an untested enforcing CSP, and no browser could be run here to test one.
- No default-src in the enforced header on purpose: it must restrict nothing beyond the four safe directives.
- connect-src in the report-only policy stays 'self' https: wss: so that, when it is later enforced, live-class WebRTC, Cloudflare and the API still work; tighten it only after watching the reports.
- Permissions-Policy disables only clearly-unused features, never the media/location ones the classroom needs.

## D-EDU-148 · 2026-12-29 · How coding practice works (C-EDU-112)
- This amends D-EDU-126 ("Python is not offered for now"): Python is now offered in coding practice, because EDUCOM serves the interpreter itself instead of loading it from outside. The Office code files stay web page and JavaScript only.
- Quizzes are not repeated here: "Practise on your own" already plays the school's question bank. Coding practice is for code only.
- The starter set lives in code, not in the database, so every school has it with no import and it can be corrected in one place. A challenge's slug never changes, because students' solves point at it.
- The server holds the expected answers. A hidden check's input goes to the browser (the code needs it) but its answer never does. The browser sends what the code gave and the server decides.
- Points count once per challenge and trying again costs nothing, since that is how code gets written. 15 tries a minute at most.
- Leaderboard: students only, inside their own school only, first name and one initial, top ten and your own place. No boards across schools. The school admin can hide it from students. Points never touch marks, competency scores or report cards, so the "no ranking" rule of the Lower Secondary Curriculum stands.
- Teachers can try a challenge, but nothing is recorded for them.
- Left out from the portals: locking challenges behind lessons (the lab is open), a points shop, national boards.

## D-EDU-149 · 2026-12-29 · How competitions work (C-EDU-113)
- No money moves here. The fee is a note for families and a "received" mark for the teacher's own list; real payments stay in Fees, so the books have one source.
- Parents' agreement to a trip stays in Permission slips; the competition page links there.
- A learner is in a competition once, in one category (a unique index makes sure of it).
- Not going through is shown on the page but never pushed to a phone; joining, going through and results are.
- Taking a learner off the list is for mistakes; "withdrew" keeps the record.
- Left out from the portals: registration and payment to an outside organiser, boards across schools, photo galleries.

## D-EDU-150 · 2026-12-29 · Course certificates (C-EDU-114)
- The learner says when a lesson is done; EDUCOM doesn't guess from scrolling or time on the page. The certificate therefore says "finished all lessons", never a grade, and states that it isn't a UNEB or other national certificate.
- A course finishes once. Lessons added later don't take a certificate back, and a finished course can't be unticked.
- A creator who isn't staff (a parent, for example) sees learners by first name and one initial, and can't open their certificates.
- No public page to check a certificate by its number, because it would show a child's name to anyone. The school can look the number up on the course's page.

## D-EDU-151 · 2026-12-29 · How questions and feedback work (C-EDU-115)
- Not a second chat: a question has a title, a state (waiting, answered, closed) and an end, so a teacher sees what still waits. Chat's end-to-end encrypted messages stay as they are.
- A student can only ask teachers who teach their class this year, so nobody else at the school can be written to this way.
- One adult writing to one child is always open to the school's admins and safeguarding leads, and the page says so before sending. That is why these messages are not end-to-end encrypted.
- Notices never carry the message's text.
- At most 10 open requests a person and 30 messages an hour.
- Feedback carries the sender's name. Anonymous feedback was left out: it invites abuse the school couldn't follow up, and "Report a concern" already covers safety.

## D-EDU-170 · 2026-12-29 · How Office reads and writes Word, Excel and PowerPoint (C-EDU-130)
- Own code instead of a library. The usual libraries write one format each, add large downloads to a page people open on mobile data, or are no longer kept up; EDUCOM needs only words, tables, numbers, formulas and slides.
- The browser reads the file rather than the server: nothing is uploaded, it works on a slow connection, and a harmful file never reaches the server from the page. The API has to read files on the server, so the reader has hard limits (10 MB file, 80 MB unpacked, 5,000 parts, no DTDs, nothing fetched from outside).
- EDUCOM's own kinds of file stay as they are. Opening makes an EDUCOM copy, and the page says what was left out rather than hiding it.
- Spreadsheets leave as .xlsx only, as the owner asked, in the page and the API.

## D-EDU-171 · 2026-12-29 · How linking to Google Drive and GitHub works, and who may (C-EDU-131)
- Smallest permission each service has. Google: drive.file, which Google counts as non-sensitive, so no security assessment is needed; full Drive access would need one every year. GitHub: a GitHub App rather than an OAuth App, because an OAuth App can only ask for every private repository at once.
- Each person links their own account. There is no school-wide Drive link: one key to a whole school's files would be too much to lose.
- Default (mine, the owner can change it): staff may link, students may not until their school says so. Many users are children, files saved outside can't be seen or deleted by the school, and both services ask for people to be at least 13.
- Google's own file list (Picker) runs in the browser and needs the person's short-lived Google key there. Accepted: it lasts an hour at most and opens only files the person picked. The renewal key never leaves the server.
- Copies, not live editing: opening makes an EDUCOM file, saving sends one back. Two-way syncing was left out because it could lose work on either side.
- EDUCOM never saves into a repository's .github folder, since files there can run code.
## D-EDU-160 · 2026-12-29 · Grade scales by class (C-EDU-120)
- A scale belongs to class levels, not to subjects or single classes: S5 and S6 share one, and a level uses one scale at a time.
- Kept in the school's settings, not a new table: it is a handful of rows read with every page, and a school without scales is byte for byte what it was.
- The three starting points are common school practice and say so. UNEB and Cambridge set their own boundaries by paper and year, so no official boundary is claimed.
- The scale in force is applied to earlier terms too, as already happens when the school edits its own scale. The page says this before saving.

## D-EDU-161 · 2026-12-29 · Marks from Excel (C-EDU-121)
- All or nothing: half a class entered from a file with a mistake is harder to put right than a file sent back.
- The screen shows the marks before anything is saved, because a teacher should see what a file did.
- Matching is by admission number with the name as a check, never by name alone.
- Downloading a mark sheet counts towards the records-an-hour limit and is logged, but not towards the 20 exports a day, because a teacher with many classes would run out on an ordinary marking day.

## D-EDU-162 · 2026-12-29 · Weighted tests (C-EDU-122)
- Tests feed the coursework mark only. The exam has its own share already, set by the school, and nothing after the mark sheet needs to know that tests exist.
- Weights are set against each other rather than adding up to 100, so adding a fourth test doesn't mean retyping the other three. The page shows the per cent each one comes to.
- On the API, a coursework figure for a sheet with tests is refused unless it is the figure already there, so an older integration can't type over tests without knowing.
- Not applied to new-curriculum classes, which score activities of integration on their own page.

## D-EDU-163 · 2026-12-29 · A shared screen is not an account (C-EDU-123)
- The idea came from a shared class login. A real login shared by a class would carry a user, a role and a session, and every new page would have to remember to keep it out. A separate table and a cookie for one address can't reach anything by mistake.
- Totals of a secret ballot are held back in steps of five, because a class watching a live screen would otherwise see how the person who just voted voted. The held totals are stored once, so two screens can't be compared.
- Wrong codes have their own limit (20 in 15 minutes from one network) and don't count towards the sign-in block, so a pupil guessing codes can't lock the school out of EDUCOM.
- The feature is not gated by a school's plan, only by the safety control. The owner may want to sell it later.

## D-EDU-164 · 2026-12-29 · The video library (C-EDU-124)
- The owner asked to borrow the idea and build EDUCOM's own, so no video, title or list from the other system was copied.
- Library links are followed, not copied, because a takedown request has to work everywhere at once.
- A reason why EDUCOM may use each video is required before it can be saved.
- Subjects and classes are plain words, not a school's own records, because every school names its subjects for itself. The add form picks the school's subject when the names match.

## D-EDU-165 · 2026-12-29 · Lesson recording (C-EDU-125)
- Only the recording teacher's own side is kept, because recording children needs far more care, and a lesson is still useful without them.
- Storage must be a private bucket. The bucket for the app installers is public, so the code refuses to use it.
- EDUCOM never creates the bucket: it costs money, so it is the owner's step.
- No help article and no line on the public features page while it is off, so nobody is promised it.
- A muted microphone or a camera shown as off is not recorded either: what the buttons say is what is kept.

## D-EDU-152 · 2026-12-29 · Topic progress (C-EDU-117)
Defaults chosen while the owner was away ("i let you auto drive"); any of them can be changed.
- Progress is the class's, not one learner's. A learner's own level in a topic is already on the competency sheet.
- Covered means a teacher said the topic is finished. EDUCOM doesn't guess it from the number of lessons or the timetable.
- The people who may enter marks for a class and subject may record its lessons, so nobody needs a new permission.
- Students and parents read the teacher's note but not who wrote it. The form says that they can read it.
- The lesson ticks and certificate on marketplace courses stay, because the owner then asked that nothing be removed. They work for any course.
- No notice is sent when a topic is covered: a school teaches hundreds of lessons a week.

## D-EDU-153 · 2026-12-29 · Subject practice (C-EDU-118)
Defaults chosen while the owner was away; any of them can be changed.
- Nothing about coding, not even as one subject among others (the owner's rule, recorded as D-EDU-172). A school that teaches ICT can write its own questions like any other subject.
- Questions come only from the school's own bank. EDUCOM ships none, so none can be wrong for a school's syllabus.
- Fewer points after a miss, because the answer has been shown by then. Not zero, so going back over mistakes is worth doing.
- The page stays at /lab/practice, so links from this morning still open.

## D-EDU-154 · 2026-12-29 · Kinds of competition (C-EDU-119)
- The kind is a label and a starting point, nothing more, so one set of pages serves every contest.
- The stages and categories offered are common words (school round, district round, finals), not any organiser's own programme.

## D-EDU-172 · 2026-12-29 · EDUCOM doesn't teach coding (C-EDU-132)
- Set by the owner: "educom doesnt theach coding", "educom and innovate are entirely independent from eachother, and two separate and different products of the same company, so i dont expect anything inconcern with coding except upon request". Nothing about coding is added to EDUCOM unless the owner asks for it.
- Old code files are kept and readable rather than deleted: they are people's own work, and the owner asked for the feature to go, not the files.
- Linking to GitHub stays. The owner asked for it, and it stores documents, spreadsheets, slides and designs like Google Drive does.

## D-EDU-173 · 2026-12-29 · How consent works (C-EDU-133)
Defaults chosen while the owner was away; any of them can be changed.
- No answer is stored as empty and never counts as a yes. It warns the school and, beyond the under-13 rule that already existed (C-EDU-034), blocks nobody from enrolling or signing in.
- A no to enrolment or to keeping records stops a new enrolment. For a learner already enrolled, a no to records or to storage abroad is a request the school must answer, as before; the record keeps its yes and shows that the parent said no.
- A no to storage abroad can't move the records, because EDUCOM has one database. It turns off the AI workspace and linked accounts for the learner; so does no answer on a record that has others.
- A no to health details stops new ones. The ones on record stay until the school answers the request, because removing an allergy without anyone looking could hurt a child.
- A no to chat and live classes doesn't touch the class feed, mail, questions to teachers or watching a recorded lesson.
- Staff can't turn a parent's own no into a yes, and can't record a no to enrolment (they change the student's status instead). A parent can't answer from a support sign-in. Any one linked parent or guardian can answer, and the latest answer stands.
- The parent sees nothing chosen beforehand, and sees what the school wrote down beside each question.
