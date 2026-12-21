# Verification

## 2026-12-18 · C-EDU-001
- V-EDU-001 `npx eslint "src/app/(site)/login" src/app/login`: no findings. VERIFIED.
- V-EDU-002 `next build` (web, dummy env, no database): succeeded; routes `/login` and `/login/mfa` both listed. VERIFIED.
- V-EDU-003 `next start` locally: `GET /login` 200, `GET /login/mfa` 307 (redirect to /login with no pending code, as before). VERIFIED.
- V-EDU-004 Visual check on desktop and phone widths, and a real sign-in on the Vercel preview: NOT VERIFIED yet (no local browser; to be checked on the preview).
- Note: `tsc --noEmit` without a prior `next build` reports missing generated globals (PageProps, LayoutProps) across the app; pre-existing, unrelated, and none in the sign-in files.

## V-EDU-005 (2026-12-18): Vercel preview build: VERIFIED
Deployment dpl_HCMtqXzGPLmB9pPCzC1V6j47o5Qs for commit 89fbe34 on login-split-screen reached READY. Alias alffy-educom-git-login-split-screen-alffy-alfinega.vercel.app. Opening it needs a Vercel sign-in, so V-EDU-004 (visual check and a real sign-in) stays NOT VERIFIED.

## V-EDU-004 amendment · 2026-12-18
- On-screen check of the preview at 1440x900 and 500 wide (remote browser via share link): header, green showcase panel, sign-in column and footer render; on phones sign-in comes first, showcase below. VERIFIED (screenshots).

## V-EDU-006 · 2026-12-18 · Production after merge (PR #58, squash 67ba6d3)
- Vercel production deployment dpl_9K9LkE3dm7PGhRcYTuHw5AErQkaW READY. VERIFIED.
- https://educom.alfinega.com/login renders the split-screen page with site header and footer at 1440x900. VERIFIED (remote browser screenshot).
- Sign-in itself not exercised on production (no test account used). NOT VERIFIED; actions.ts unchanged.
- Revert path: Vercel rollback to dpl_4G4gzWC4GzSy2M5HNk9gEE2nTCYe (commit a02b852), or `git revert 67ba6d3` on alffy.

## 2026-12-19 · C-EDU-002 (local Postgres 16, demo seed)
- V-EDU-007 `npm test` (web): 62 pass, 0 fail, including the new tests/campus.test.ts (5 tests: campus limit, shared classes, codes, fee items). VERIFIED.
- V-EDU-008 `tsc --noEmit` after `next typegen`: no errors. `eslint`: no errors (1 old warning in public/sw.js). `next build`: succeeded, /campuses listed. VERIFIED.
- V-EDU-009 Migration on a database built from `alffy` (0000 to 0015 plus the old demo seed), then 0016: one "Main campus" per school, 0 classes without a campus, departments Finance, Humanities, Languages, Sciences, Sports created from names in use. VERIFIED.
- V-EDU-010 Server actions called over HTTP against `next start` as the demo admin: add campus (code derived "NC"), move S4 A to it, set the Sciences HOD to it, remove a campus with classes (refused with the count), rename Sciences to Science (1 staff role and 5 subjects renamed), remove a department in use (refused). VERIFIED.
- V-EDU-011 Signed in as the Sciences HOD (now tied to the new campus): /students lists only S4 A, labelled with its campus; the admin still sees every class labelled with its campus. VERIFIED.
- V-EDU-012 Fee items: Tuition (every campus), a levy for the new campus and a lab fee for the main campus; invoices generated for S4 (new campus) carry Tuition and the levy, not the lab fee. VERIFIED.
- V-EDU-013 Visual check of /campuses in a browser: NOT VERIFIED (no browser can reach the local server; HTML returned 200 with every section).

## 2026-12-19 · C-EDU-003 (local Postgres 16, demo seed)
- V-EDU-014 `tests/onboarding.test.ts`: 4 pass (levels and graduating level, terms with 21-day holidays ending on the year's last day, subjects per stage, codes). VERIFIED.
- V-EDU-015 onboardSchool over HTTP as the demo System Admin: "Light High School Seguku" with O-Level and A-Level created as LHSS-001 (UG, UGX), 6 levels, 6 streams on its main campus, 3 terms, 8 subjects, 6 departments, admin account with must-change-password. Linking an existing account worked (Kira Hill Primary, KHP-001). Duplicate code refused. A school Institution Admin was refused. VERIFIED.
- V-EDU-016 `tsc` clean, `next build` succeeded. VERIFIED. Look of the form in a browser: NOT VERIFIED.

## 2026-12-19 · C-EDU-002 went live
- V-EDU-017 Live database (Neon project educom, main branch): backup branch `backup-before-0016-multi-campus-2026-12-19` (br-solitary-bird-bbm1sscf) made first; migration 0016 applied in one transaction with its row in drizzle.__drizzle_migrations (17 rows). After: 1 campus for 1 school, 0 of 16 classes without a campus, 11 departments from names in use. VERIFIED.
- V-EDU-018 PR #59 squash-merged to `alffy` as d9fb3f0 on his message "Put it live" (19 Dec 15:54 UTC); production deployment dpl_9BVJHeGbHpyMnzyNsrCMpZYLjqzs started.
- V-EDU-019 Production deployment dpl_9BVJHeGbHpyMnzyNsrCMpZYLjqzs READY; https://educom.alfinega.com/api/version returns it; /campuses signed out shows the sign-in page; Vercel runtime errors for the 10 minutes after: none. VERIFIED. The signed-in /campuses page on production: NOT VERIFIED (no test account used on live).
- Revert path for C-EDU-002: Vercel rollback to dpl_2Fz4LDLmjXjxpmHmxtDFiUpvwSjS (d22de85); database: restore from branch br-solitary-bird-bbm1sscf, or leave the new tables (the old code ignores them).

## 2026-12-19 · C-EDU-004 (local Postgres 16)
- V-EDU-020 `tests/billing.test.ts`: 5 pass (periods incl. month-end clamping, annual price, limits, trial expiry and suspension, grace and recovery). Whole suite 72 pass. `tsc` clean, `eslint` no errors, `next build` OK. VERIFIED.
- V-EDU-021 Migration 0017 on the prod-like copy (after 0016): 5 plans; the existing school on an open-ended trial. VERIFIED.
- V-EDU-022 Over HTTP as the System Admin: a school moved to Basic monthly got period 2026-12-19 to 2027-01-18 and invoice EDU-2026-000001 (UGX 92,500, due 2027-01-02); Enterprise without an agreed price refused; a newly onboarded school started a trial ending 29 days later. VERIFIED.
- V-EDU-023 Billing run with chosen dates: unpaid invoice → past due on 2027-01-10 (8 days after due), next period invoiced a week ahead (EDU-2027-000001), suspended on 2027-01-24; expired trial → past due the day after, suspended 21 days later; open-ended pilots untouched. Recording both payments (MTN MoMo, reference) set the school active again and the next run kept it active. VERIFIED.
- V-EDU-024 Staff limit: with the Trial limit set to the current 4 staff, adding a fifth was refused with the plan message; after restoring 20 it succeeded. VERIFIED. Student limits use the same check (not exercised through the enrolment form). PARTIALLY VERIFIED.
- V-EDU-025 /billing as the school admin shows the pilot message and limits; /platform/billing rendered its sections (the demo System Admin is sent to /account to set up two-step sign-in, as before). Visual check in a browser: NOT VERIFIED.

## 2026-12-19 · C-EDU-003 and C-EDU-004 went live (his message "Put both live", 16:16 UTC)
- V-EDU-026 PR #60 squash-merged as 807f427 (deployment dpl_5v2WEgJ51zv5xFY7rbMdteA8wchh READY). Before #61: live counts checked (1 school, 12 staff, 12 students, inside the Trial limits of 20 and 100); backup branch `backup-before-0017-school-billing-2026-12-19` (br-tiny-breeze-bb6529ks); migration 0017 applied in one transaction with its drizzle row (18 rows); after: 5 plans, the school on an open-ended Trial. PR #61 squash-merged as ce1f0ce; deployment dpl_CzhLFxuRL221ScgegffVrkb9CWFq READY and served by /api/version. Runtime errors in the 30 minutes after: only the old pg SSL-mode warning (seen since 12 Dec). VERIFIED. Signed-in pages on production: NOT VERIFIED.
- Revert path: Vercel rollback to dpl_9BVJHeGbHpyMnzyNsrCMpZYLjqzs (multi-campus only); database restore from br-tiny-breeze-bb6529ks, or keep the new tables (unused by older code).

## 2026-12-19 · C-EDU-005 (local Postgres 16)
- V-EDU-027 `npm test` 74 pass (2 new outage tests), `tsc` clean, `eslint` no errors, `next build` OK. VERIFIED.
- V-EDU-028 /api/cron/daily: 401 without a secret and with a wrong one; with the secret, all six jobs ran and reported ok. VERIFIED.
- V-EDU-029 A plain national ID was sealed by the job (stored as k1.…) and the student page still shows the number. VERIFIED.
- V-EDU-030 Outage over HTTP: an open attempt got +25 minutes; an attempt auto-submitted during the outage was reopened with +25; a student's own submission was untouched; a later edit of a submitted attempt's answers is still refused by the database. VERIFIED. (An overlapping second outage was accepted in that run and gave the minutes twice; the overlap check was added after and refuses it: checked by `tsc`, not re-run over HTTP. PARTIALLY VERIFIED.)
- V-EDU-031 Password change: under 12 characters refused; a breached password was refused with the "couldn't check" message because this sandbox can't reach the breach service; on Vercel the service is reachable: NOT VERIFIED there.
- V-EDU-030 amendment: re-run over HTTP after the overlap check: an overlapping outage is refused with the overlap message. VERIFIED.

## 2026-12-19 · C-EDU-007 (local)
- V-EDU-036 `npm test` 76 pass on this branch (2 new), `tsc` clean, `eslint` no errors, `next build` OK. VERIFIED.
- V-EDU-037 Over HTTP as the school admin: officer saved with 21 days; a parent's request recorded (answer by 2027-01-08); a platform-wide record refused for a school admin; closing without an outcome refused, then completed; a breach recorded (45 people, names and contacts) and marked reported. VERIFIED. Look of the page in a browser: NOT VERIFIED.
## 2026-12-19 · C-EDU-010 (local Postgres 16, migrations 0019 and 0020 applied with drizzle-kit migrate)
- V-EDU-041 `npm test` 77 pass (new pickCampus test), `tsc` clean, `eslint` no errors, `next build` OK. VERIFIED.
- V-EDU-042 Over HTTP with a staff account limited to Ntinda campus: sees Ntinda stock, not Main campus stock (admin sees both); adding an item under Main campus refused ("only add records for your own campus"); an item added with no campus went to Ntinda; issuing Main campus stock refused ("Item not found"), Ntinda stock issued; in the library, Ntinda book listed and Main book hidden, issuing the Main book refused, returning a Main-campus loan refused, Ntinda book issued. Test rows removed afterwards. VERIFIED.
## 2026-12-19 · C-EDU-012 (local Postgres 16, migration 0021 applied with drizzle-kit migrate)
- V-EDU-045 `npm test` 82 pass (crypto: passcode lock, wraps, message binding to chat and version; rules: access window, second approver, missing copies), `tsc` clean, `eslint` no errors, `next build` OK. VERIFIED.
- V-EDU-046 HTTP end-to-end script (same crypto code as the browser, real server actions, local server): 37 of 37 checks passed. Only a System Master creates the platform key and only a safeguarding lead the school key; a key without a safeguarding copy or with a copy for a non-member is refused; the database holds ciphertext only; the old plain send is refused on an encrypted chat; the parent decrypts; the admin can't open the chat without a request; a short reason is refused; access is closed before approval; the asker can't approve their own request; a second lead approves; the approver can't use the asker's request; the admin decrypts with the safeguarding key; every message shown was logged; access stops when ended; key copies for a second lead; a non-holder can't hand out copies; after a passcode reset the old copy is removed, a member re-shares, and the parent reads again; a device flag opens a safeguarding case. Test data removed and roles restored afterwards. VERIFIED.
- V-EDU-047 Page loads over HTTP: chat list and conversation 200 for a member (conversation renders the client loader); a non-member admin gets 404 without a request; the case page shows the Chats section; the safeguarding page shows the key card. VERIFIED. Real-browser use: NOT VERIFIED (R-EDU-021). Support sign-in reading: NOT VERIFIED over HTTP (crypto path covered by the unit test only).
## 2026-12-19 · C-EDU-011 (local Postgres 16)
- V-EDU-043 `npm test` 76 pass (2 new receipt tests), `tsc` clean, `eslint` no errors, `next build` OK. VERIFIED.
- V-EDU-044 Over HTTP: admin opens a receipt (number, paid to date, balance, default footer); the parent opens their child's receipt and the portal links it; the parent is sent to /denied for another child's receipt, and so is a teacher without fee access; a bad prefix is refused; a good save stored prefix MHS, header and footer and the receipt shows them with the balance hidden; a teacher can't save. Local settings restored afterwards. VERIFIED. Printing on paper: NOT VERIFIED.
## 2026-12-19 · C-EDU-009 (local Postgres 16)
- V-EDU-039 `npm test` 75 pass (new carry-over test: carried subject listed, not at final level, not past the limit, not with a failed core subject), `tsc` clean, `eslint` no errors, `next build` OK. VERIFIED.
- V-EDU-040 Signed in as the demo admin: Settings shows the carry-over field; with carryOverMax 2 set in the school's settings, the Promotion page states the carry-over rule. VERIFIED. Saving the field through the Settings form over HTTP: NOT VERIFIED (covered by `tsc` only). A student row showing "Carries …": NOT VERIFIED on the page (the demo data has no such student); covered by the unit test.

## 2026-12-19 · C-EDU-008 (local)
- V-EDU-038 Tests 74 pass on this branch, `tsc` clean, `eslint` clean, `next build` OK. Over HTTP: a hostel and a route saved with a campus; with a Boarding HOD tied to the second campus, /hostel lists only that campus's hostel while the admin sees both; adding a person with the new department "Library" created its department record. VERIFIED.
## 2026-12-19 · C-EDU-005 went live (his message "Put it live", 16:22 UTC)
- V-EDU-032 CRON_SECRET added to the Vercel project (Production, sensitive; value not kept anywhere else). Backup branch `backup-before-0018-jobs-2026-12-19` (br-summer-brook-bb55bg6l); migration 0018 applied with its drizzle row (19 rows). PR #62 squash-merged as 5b7f176; deployment dpl_DPCNZsAwooRhaZpcJzRYJ4KFKukL READY; https://educom.alfinega.com/api/cron/daily answers 401 without the secret; runtime errors: only the old pg SSL-mode warning. VERIFIED. First scheduled run (00:00 Kampala, 20 Dec): NOT VERIFIED yet; check the Vercel cron log.

## 2026-12-19 · C-EDU-006 (local, against a stand-in server for the providers)
- V-EDU-033 `npm test` 76 pass (2 new), `tsc` clean, `eslint` no errors, `next build` OK. VERIFIED.
- V-EDU-034 Taking an MTN payment and an Airtel payment from Fees sent the expected token and payment requests (Basic auth and subscription key for MTN; OAuth, X-Country UG, X-Currency UGX for Airtel; 256… and local phone formats); callbacks led to status checks and both payments cleared with receipts; an unknown reference changed nothing; a malformed one was refused; a status reporting 40,000 for a 50,000 payment was left pending ("amount_mismatch"); the daily job ran its new mobile-money step. VERIFIED (stand-in only; real provider sandboxes NOT VERIFIED).
- V-EDU-035 send() with Africa's Talking settings posted username, number and text with the apiKey header and stored the returned message id; one credit used. VERIFIED (stand-in only).
## 2026-12-19 · Go-live of PRs 63 to 69 (approved by Mr. Mullo Nashiifu: "Put them live")
- V-EDU-048 Merged in order 63, 65, 66, 68 (no database change), then 64, 67, 69. Before each of the last three a Neon backup branch was made (br-cold-moon-bb9anw66 before 0019, br-bitter-violet-bbdvutkh before 0020, br-misty-mouse-bbhljg4n before 0021) and the migration applied by hand with its drizzle row. Live database now has 22 migration rows, the data protection tables, campus columns on books and stock, and the encrypted chat tables. VERIFIED.
- V-EDU-049 Before each merge, live alffy was merged into the branch (brain files kept both sides; the drizzle journal kept every entry) and `tsc`, `npm test` ran clean; the combined code before the last merge: 87 tests pass, `next build` OK, and the encrypted chat HTTP script passed 37 of 37 on the local copy. VERIFIED.
- V-EDU-050 Production deployment dpl_G24orRdqb1dtvrjTEogkARkEVeSw READY; /api/version serves it; /login 200; runtime errors in the last 30 minutes are only the old pg SSL-mode warning. VERIFIED. Signed-in production pages and the encrypted chat in a real browser: NOT VERIFIED. Encrypted chat on live stays in the old mode until a System Master creates the platform key and the school creates its safeguarding key.

## 2026-12-19 · Payroll by campus (C-EDU-013)
- V-EDU-051 `tsc` clean, eslint 0 errors, `npm test` 88 pass (new payroll-campus test: totals add up), `next build` OK. On local Postgres with 5 staff profiles (one moved to Ntinda campus), a November run made 5 payslips; the run page showed "By campus" with Ntinda campus 2 staff and Every campus 3 staff, gross USh 3,000,000 plus USh 4,500,000 equal to 5 times USh 1,500,000; `?campus=` for Ntinda listed 2 payslips. Test rows deleted after. VERIFIED (local). Live check recorded after merge.

## 2026-12-20 · Overnight checks
- V-EDU-052 Payroll by campus (PR 71) live: production deployment dpl_2YaUcEcewKs7o2eH1iHJHBsx6tXg READY on commit 9a347f1, /login 200, no runtime errors in the 30 minutes after. VERIFIED. First nightly scheduled run: audit entry jobs.daily at 2026-12-19 21:18 UTC, all 7 jobs ok (billing, marketplace, exams, settlements, mobile money, support sign-in, ID sealing). VERIFIED.
- V-EDU-053 Events calendar (C-EDU-014), local only: `tsc` clean, eslint clean on the new files, `npm test` 95 pass (7 new date tests), `next build` OK, migration 0022 applied to local Postgres. Over HTTP: admin added 4 events (form refused an end time before the start); parent saw the whole-school event and their child's class trip but not the staff meeting or another class's trip; teacher saw all; parent's "Coming" answer saved and the admin saw "1 coming"; parent's cancel refused, admin's cancel worked; in-app notices reached each audience. Nightly job: first run sent 2 reminders for the next day, second run sent 0. Test rows deleted. VERIFIED (local). NOT VERIFIED on live (not merged).
- V-EDU-054 (2026-12-20) Android app end-to-end test: the two failures on 19 Dec (runs for the daily-jobs PR at 16:20 UTC and the carry-over PR at 17:09 UTC) both ended with "the app stopped" right after the sign-in fields were filled; the emulator log shows the app's process removed with no Java crash, no crash-buffer entry and no tombstone. The same carry-over code passed at 16:39 UTC, and the run on PR 72 (current alffy plus the calendar) passed on 20 Dec. Cause NOT FOUND (no crash record); not reproduced on current code. PARTIALLY VERIFIED.

## 2026-12-21 · Rubrics (C-EDU-015)
- V-EDU-056 `tsc` clean, eslint clean on the changed files, `npm test` 99 pass (4 new rubric tests), `next build` OK, migration 0023 applied locally. Over HTTP on the local copy: teacher set work with a two-line rubric (out of 10 worked out from it) and a bad rubric was refused with the line's reason; a test student account (made for the check, then deleted) saw "How it will be marked" and handed in; marking with one level missing was refused; marking with levels Good and Clear saved 7 of 10 even though 99 was typed; the student then saw 7/10 with the chosen levels highlighted and the teacher's form kept the picks. A plain assignment without a rubric still set and marked as before (15 of 20). Test rows deleted. VERIFIED (local).
## 2026-12-21 · Events calendar go-live (owner: "calendar and every next feature that ypu have already build and i do a review")
- V-EDU-055 Neon backup branch br-patient-base-bbdv0t9v made first; migration 0022 applied by hand with its drizzle row (live database now 23 migration rows). PR 72 squash-merged as cddb339; production deployment dpl_HGxf1jHb1ntGMufUyoVZHn5SDKaK READY; /api/version serves it; /events answers 200 (sign-in page when signed out); runtime errors in the 15 minutes after are only the old pg SSL-mode warning. VERIFIED. Signed-in use of /events on live: NOT VERIFIED (no live test sign-in from here).

## 2026-12-21 · Rubrics go-live (owner: "yes, put very feature you have already built live, all permissions granted")
- V-EDU-057 Backup br-plain-pond-bbejuzgs made first and migration 0023 applied by hand (live database 24 migration rows); PR 74 brought up to date with alffy (brain files kept both sides), 99 tests pass, preview built, squash-merged as 2e33b48; production deployment dpl_5d854mZxDe5CWwcXMM1bfshyWJdt READY and served by /api/version; runtime errors in the 10 minutes after are only the old pg SSL-mode warning. VERIFIED. Signed-in use of rubrics on live: NOT VERIFIED.
- Check of the repository on 21 Dec: no open pull requests; the only closed-unmerged ones are an old app-test trial and five dependency updates from Dependabot, none of them a feature.

## 2026-12-21 · Notification settings (C-EDU-017)
- V-EDU-059 `tsc` clean, eslint clean on the changed files, `npm test` 103 pass (4 new tests), `next build` OK, migration 0024 applied locally. Over HTTP on the local copy: the parent's account page showed 8 boxes, all ticked; saving with Announcements unticked stored only that topic; an announcement to the whole school then reached 5 staff accounts but not the parent, while a new event still reached the parent; the page showed Announcements unticked afterwards. Test rows deleted and the parent's setting reset. VERIFIED (local).

## 2026-12-21 · Notification settings go-live (owner: "Put it live")
- V-EDU-060 The Neon project refused a new backup branch (branch limit reached), so a Neon snapshot snap-still-dew-bblskvfs was taken of the main branch instead; migration 0024 applied by hand with its drizzle row (live database 25 migration rows). PR 77 squash-merged as 996ec42; production deployment dpl_3VGBt4xinNicRWnTisECf1BJrkur READY and served by /api/version; /login 200; runtime errors in the 10 minutes after are only the old pg SSL-mode warning. VERIFIED. Signed-in use of the settings on live: NOT VERIFIED.

## 2026-12-21 · Old Neon backup branches deleted (owner: "delete all the old backups", 08:06 UTC; keep today's snapshot)
- V-EDU-061 Deleted the 9 backup branches of project billowing-queen-61239179: br-solitary-bird (before 0016), br-tiny-breeze (0017), br-summer-brook (0018), br-cold-moon (0019), br-bitter-violet (0020), br-misty-mouse (0021), br-silent-resonance (before the password reset), br-patient-base (0022), br-plain-pond (0023). list_branches afterwards shows only `main` (br-morning-hat-bbvfnkpd, production); list_snapshots still shows snap-still-dew-bblskvfs (before 0024). VERIFIED.

## 2026-12-21 · C-EDU-018 (local Postgres 16, demo seed, migrations 0000 to 0025 with drizzle-kit migrate)
- V-EDU-062 `npx drizzle-kit generate` produced 0025 with only the intended additive statements (one enum, nine nullable or defaulted columns, two partial unique indexes, one check). `npm test` 108 pass (5 new curriculum tests: choices per stage, list counts, name and alias matching, catalogue plan including re-run and taken codes, identifier checks). `tsc --noEmit` clean, eslint clean on changed files, `next build` OK. VERIFIED.
- V-EDU-063 Real browser (Playwright Chromium against `next start`), 22 of 22 checks passed: admin opens /curriculum; S4 (marks) results list shows Pos.; "Put S1 to S4 on the LSC" switched S1 to S4; S4 results list then has no Pos. or GPA column and shows the explanation; the report card has no Position or GPA box and no Grade column and shows the key and the LIN; adding the NCDC list marked 8 existing subjects and added 15, a second press added 0; a duplicate subject code and a malformed UNEB code were refused; a new subject saved; the school centre number saved; a LIN saved upper-cased; an index number not starting with the centre number saved with a warning; a LIN already on another learner was refused; a matching index number saved cleanly; the teacher was sent to /denied on /curriculum; the parent's report card for their S4 child showed no Position or GPA; switching S4 back to marks brought Pos. back. Local test changes reset afterwards. VERIFIED (local).
- V-EDU-064 NOT VERIFIED: a campus-bound admin being refused on the curriculum actions (code path shared with the campuses page, not exercised here); onboarding a new school with O-Level starting on LSC (covered by `tsc` and the unit test of the defaults only); live database and production (not merged).

## 2026-12-21 · Curriculum foundation go-live (owner: "Yes, put it live", 08:20 UTC)
- V-EDU-065 A Neon snapshot was refused ("snapshots limit exceeded": the project holds one snapshot), so a backup branch was made instead now that the old ones are gone: br-autumn-lab-bbechm08 `backup-before-0025-curriculum-2026-12-21` (no compute). Migration 0025 applied by hand in one transaction with its drizzle row (sha256 6fd9cf3e…, when 1797840357052); live database now 26 migration rows and 0 levels on `lsc` (no backfill, as designed). VERIFIED. Merge and production check recorded after merge.

## 2026-12-21 · C-EDU-019 Zod on every server input
- V-EDU-066 `grep` for `fd.get(`/`formData.get(` outside a Zod parse in `web/src` finds none. `tsc --noEmit` clean, eslint clean on `web/src`, `next build` OK, `npm test` 116 pass (8 new form-reader tests: flags, ids, blank optional ids, multi-values, length caps, files refused as text, runtime versions). VERIFIED. Signed-in clicks through each changed form in a browser, and production: NOT VERIFIED.
