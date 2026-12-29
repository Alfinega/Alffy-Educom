# Tasks

## 2026-12-18
- [ ] Check the preview of the new sign-in page on desktop and phone (V-EDU-004).
- [ ] Owner's yes before merging to `alffy` (production).

## 2026-12-19
- [ ] Owner approves the multi-campus pull request; then run migration 0016 on the live database and merge (in that order).
- [ ] Filter transport, hostel, library, inventory and payroll by campus for campus-bound admins (R-EDU-005).
- [ ] Department picker when adding people (R-EDU-006).
- [ ] School onboarding (next pull request), then school billing with the five priced plans.
- [ ] Owner to confirm plan prices and limits (placeholders from the spec's ranges) and VAT treatment before invoicing a real school.
- [ ] Choose a plan for the live pilot school (open-ended trial today).
- [ ] Scheduler to run the billing run daily (next change).

## 2026-12-19 (night)
- [ ] Before full go-live on 1 Jan 2027: replace the shared development passwords and remove test accounts on the live database (R-EDU-022). The password reset itself is the owner's step.
- [ ] Check the first nightly scheduled run (/api/cron/daily) in Vercel logs after 21:00 UTC on 19 Dec.

## 2026-12-20 · Go-live list for 1 Jan 2027 (amendment)
- [ ] Shared development passwords replaced and test accounts removed on the live database (R-EDU-022); the reset is the owner's step.
- [ ] Encrypted chat switched on: a System Master creates the platform key on /platform, then the school creates its safeguarding key on /safeguarding (R-EDU-020). Until then chats stay in the old sealed mode.
- [ ] Hosting plan before paid use: the Vercel project is on the Hobby plan (runtime logs kept 1 hour; Hobby is for non-commercial use), and the design plan proposed moving to Cloudflare. Owner to decide before schools pay.
- [ ] Events calendar (PR 72) waits for the owner's yes; it adds migration 0022.
- 2026-12-21 amendment: hosting item above is settled by the owner ("i already have a hosing plan to place it on"); the move itself is still to be planned with him. Events calendar is live (V-EDU-055).
- [ ] 2026-12-21 Owner to decide which old Neon backup branches can be deleted (R-EDU-023).
- [ ] 2026-12-21 Rework the report card (live) and the held transcript for the new curriculum once the research task reports (scores 1 to 3 per topic, no ranking; claim from the research, to check).
- [x] 2026-12-21 Old Neon backup branches: owner chose to delete all 9 and keep today's snapshot; done (V-EDU-061).

## 2026-12-21 · Curriculum
- [ ] Owner's yes to put C-EDU-018 live; then Neon snapshot, migration 0025 by hand with its drizzle row, merge, check.
- [ ] After go-live: the school admin presses "Put S1 to S4 on the Lower Secondary Curriculum" and "Add the NCDC lower secondary subjects", and fills UNEB codes and the centre number.
- [ ] Step 2: topics, competencies and learning outcomes per subject, class and term (CSV import); elective registration fixed from S3.
- [ ] Ask a school for NCDC's assessment guidelines and UNEB's capture template (bands and export format).

## 2026-12-21 · Curriculum step 2 (C-EDU-021)
- [x] Step 1 (C-EDU-018, C-EDU-019) live.
- [x] Step 2 built: topics, competencies and learning outcomes with Excel import and export; S3 and S4 electives fixed from S3.
- [ ] Owner's yes to put C-EDU-021 live; then a Neon backup branch, migration 0026 by hand with its drizzle row, merge, check.
- [ ] After go-live: each school loads its syllabus from Excel (template on Topics and competencies) and records S3 electives.
- [ ] Step 3: gradebook scoring learners 1 to 3 against these topics.
- [x] 2026-12-21 C-EDU-021 live (V-EDU-075, V-EDU-076).

## 2026-12-21 · Curriculum step 3 (C-EDU-023)
- [x] Step 3 built (V-EDU-080 (C-EDU-023), V-EDU-081) and live (V-EDU-083, V-EDU-084, V-EDU-085).
- [ ] After go-live: teachers fill Teaching > Competency scores per class, subject and term; admins publish.
- [ ] Step 4: LSC report card, transcripts reworked for LSC classes, UNEB results record (gap items 12 to 14).
- [ ] Step 5: UNEB pack: CA scores, completeness check, deadline reminders and locking, score export (gap items 15 to 18; UNEB's own upload format is still unconfirmed).

## 2026-12-21 · Curriculum step 4 (C-EDU-024)
- [x] Step 4 built: LSC report card, transcripts (PR 76 folded in) and UNEB results.
- [ ] Put C-EDU-024 live: Neon backup branch, migration 0028 by hand with its drizzle row, merge, check.
- [ ] PR 76 (held transcripts) is superseded by C-EDU-024; close it once C-EDU-024 is merged (owner's PR, left open).
- [ ] Print an LSC report card in a real browser and show it to a school (R-EDU-035).
- [x] 2026-12-21 C-EDU-024 live (V-EDU-089, V-EDU-090).
- [ ] Step 5: UNEB pack (C-EDU-025).

## 2026-12-21 · Curriculum step 5 (C-EDU-025)
- [x] Step 5 built: UNEB pack with completeness check, CSV, deadlines, reminders and locking.
- [ ] Put C-EDU-025 live: Neon backup branch, migration 0029 by hand with its drizzle row, merge, check.
- [ ] After go-live: each school sets UNEB's counted terms and deadlines from the next circular on Teaching > UNEB pack.
- [ ] Get UNEB's capture template from a school and match the CSV (R-EDU-037).
- [x] 2026-12-21 C-EDU-025 live (V-EDU-094, V-EDU-095). Curriculum steps 1 to 5 are all live.
- [ ] Check the first nightly uneb_deadlines job result in the logs after 21:00 UTC (only sends when a school has deadlines set).
- [x] 2026-12-21 C-EDU-026 live: the UNEB pack downloads as .xlsx (V-EDU-098).

## 2026-12-21 · Gap check against the master specification (read-only, no code changed)
- Ask (Mr. Mullo Nashiifu, 10:26 UTC): list what isn't built yet, leaving out technology choices; build nothing. He chose (10:37 UTC) to keep only this summary here, since the repository is public; the full list is in his private Claude Doc "EDUCOM: what's not yet built against Master Specification V5.0".
- Result at commit 7b4ec5e: 82 features not fully built: 38 not built, 38 partly built, 6 waiting on his decisions (uploads, secondary only, Uganda first).
- [ ] Before 1 Jan 2027, the gaps that matter most:
    - [ ] Real fee payments: MTN MoMo and Airtel Money tested with real sandbox keys, and the licensing route for holding fees settled (R-EDU-014, R-EDU-015).
    - [ ] Charging schools: confirmed plan prices and VAT, plan limits on features, paying EDUCOM in the app (R-EDU-009, R-EDU-010, D-EDU-017).
    - [ ] Parent consent: parents can see and withdraw consents, and the system enforces them (Uganda Data Protection and Privacy Act 2019).
    - [ ] Data protection controls: a cap on mass exports, a second approval for bulk deletes, a write-once audit log.
    - [ ] Promotion on the new curriculum for S1 to S3 (R-EDU-032).

## 2026-12-21 · After C-EDU-027 (Add user)
- [ ] Owner to confirm the level rule defaults: System Operators adding school admins (R-EDU-040), a Master adding Masters (R-EDU-041), HODs adding staff only in their department.
- [ ] Decide how students without email sign in (R-EDU-042).
- [ ] Not built: adding parents from Add user (they come with a student's guardians, or from Settings), and an emailed invite link in place of the temporary password.

## 2026-12-21 · After C-EDU-028 (amendment, append-only)
- [x] Level rule defaults confirmed by the owner, with System Master creation limited to his account and Institution Admin creation to System Admins and Masters (D-EDU-070).
- [ ] Set EDUCOM_OWNER_EMAILS on the Vercel project to the owner's EDUCOM sign-in email (his step, or with his yes and the email).
- [ ] Students without email still enrol with no sign-in (R-EDU-042); no username sign-in exists to reuse.
- [ ] 2026-12-21 Any future bulk delete of personal records must go through a second person's approval (gap item; none exists today, C-EDU-030).

## 2026-12-22 · Build sequence (owner: "do all the remaining features, all of them, find a way of sequencing them"; "Live once checks pass")
- The 76 open items are ordered in five waves in the owner's private Claude Doc "EDUCOM build sequence for the remaining features" (kept out of this public repository, like the gap list).
- [x] Wave 1 item 1: promotion on the new curriculum and resits (C-EDU-031).
- [x] Wave 1 item 2: VAT on invoices and modules per plan (C-EDU-032). Final prices and VAT rate are the owner's to enter on Platform > School billing.
- [x] Wave 1 item 3: records-per-hour limit and cross-school alerts (C-EDU-033). Two-person approval for bulk deletes waits for a bulk delete to exist.
- [x] Wave 1 item 4: under-13 consent enforced and medical records sealed (C-EDU-034).
- [x] Wave 1 item 5: Excel bulk import, full student template, admissions applications (C-EDU-035).
- [ ] Wave 1 items 6 to 9, then Waves 2 to 5.

- [x] 2026-12-22 Wave 1 item 6: report card PDFs, bulk class download and email to parents (C-EDU-036). Real email needs SMTP settings on Vercel.
- [x] 2026-12-22 Wave 1 item 7: audit log search, filters and CSV download (C-EDU-037).
- [x] 2026-12-22 Wave 1 item 8: parent details change requests and digital permission slips (C-EDU-038).
- [x] 2026-12-22 Wave 1 item 9 (part): welcome email for new schools; school colour, email name and reply address, payment ways (C-EDU-039). Still to do: whole-school data export.
- [x] 2026-12-22 Wave 1 item 9 (data export): a copy of the school's records as one Excel file (C-EDU-040). Wave 1 is built.
- [x] 2026-12-22 Wave 2 item 12 (part): expenses, finance reports and export, 12-month trend (C-EDU-041). Next: refunds with two-person approval; billing cycles other than per term.
- [x] 2026-12-22 Wave 2 item 12 (part): refunds with two-person approval (C-EDU-042). Next: billing cycles other than per term.
- [x] 2026-12-22 Wave 2 item 12 (part): monthly and yearly billing (C-EDU-043). Wave 2 item 12 is built.
- [x] 2026-12-22 Wave 2 item 13 (part): income statement, debts by age, statement matching (C-EDU-044). Next: tax engine (VAT and withholding).
- [x] 2026-12-22 Wave 2 item 13 (tax engine): withholding tax on expenses and VAT by month (C-EDU-045). Wave 2 item 13 is built.
- Amendment 2026-12-22 to the line "Wave 1 is built" above: two parts of Wave 1 are not built. Two-person approval for deletes over 100 records waits for a bulk delete to exist (none today, D-EDU-072); choosing a currency is not built and EDUCOM stays in UGX.
- [x] 2026-12-22 Wave 2 item 15: receipt designer with live preview, paper sizes, signing lines and check codes, plus a public Check a receipt page (C-EDU-046). The logo waits for uploads.
- [x] 2026-12-22 Wave 2 item 11: paying EDUCOM in the app and paid SMS credits (C-EDU-047). Owner to enter the SMS price and EDUCOM's bank details on Platform billing; mobile money in the app needs EDUCOM's MTN and Airtel keys.
- [x] 2026-12-22 Wave 2 item 14 (part): payout accounts with identity checks and the 48-hour wait after a change; payment clearance by country (C-EDU-048). Still to do: money-laundering monitoring; sending payouts through a bank or mobile money API (needs those accounts).
- [ ] Before the next payout: each school's admin adds a payout account and EDUCOM checks it. Owner: record Uganda's clearance route when it is settled.
- [x] 2026-12-22 Wave 2 item 14 (part): money-laundering checks (C-EDU-049). Wave 2 is built except what needs outside accounts: real MTN and Airtel sandboxes (item 10), sending payouts through a bank or mobile money API, and an identity-check service.
- [x] 2026-12-22 Wave 3 item 16 (part): sign in with a code or link sent by email (C-EDU-050). Next: passkeys, QR sign-in.
- [x] 2026-12-22 Wave 3 item 16 (part): passkeys (C-EDU-051). Next: student biodata and a login for every student (his asks of 22 Dec), then QR sign-in.
- [x] 2026-12-22 Student biodata (editable), a login for every student, direct adding of existing students (C-EDU-052). Next: QR sign-in. Later: student sign-in by username in the mobile app.
- [x] 2026-12-22 Wave 3 item 16: QR sign-in (C-EDU-053). Next: item 17 (login attack responses, device checks, sign-up verification).
- [x] 2026-12-22 Wave 3 item 17: blocked networks, device recognition, impossible travel (C-EDU-054); refresh-token reuse and sign-up verification don't apply yet (D-EDU-096). Next: item 18 (break-glass, legal hold, recovery, penalty ladder, automated erasure).
- [x] 2026-12-22 Wave 3 item 18: break-glass, legal holds, erasure with 30-day recovery and two-person approval, school penalty ladder (C-EDU-055). Next: item 19 (moderation appeals and bulk actions, age ratings, plagiarism checks).
- [x] 2026-12-22 Wave 4 item 21: chat online status, typing, read receipts, push notifications (C-EDU-058). Live with VAPID keys set in Vercel.
- [x] 2026-12-22 Wave 4 item 22: to-dos in the timetable and calendar, QR registers, location check (C-EDU-059). Next: item 23 (staff meetings, waiting rooms, breakout rooms; recording waits for storage).
- [x] 2026-12-22 Wave 4 item 23: staff meetings, waiting rooms, breakout rooms (C-EDU-060). Recording waits for file storage (no uploads for now). Next: item 24.
- [ ] API coverage under D-EDU-104 (updated with each change). Checked with a key: school profile, terms, classes, subjects, students, results, attendance (list, mark, QR registers), fees (invoices, payments), timetable, announcements, online classes and staff meetings, to-dos. Still to add and check: the rest of the live features, module by module (admissions, assignments, exams, grading and report cards, events, chat, feed, marketplace, wallet, library, hostel, transport, inventory, HR and leave, payroll, alumni, voting, safeguarding, users and roles, settings, billing, privacy, integrations, notifications).
- [ ] API coverage update (C-EDU-061): also checked with a key now: events calendar, notifications, admissions, assignments and marking, library. Still to add: exams, grading and report cards, chat (metadata only, messages are end-to-end encrypted), feed, marketplace, wallet, hostel, transport, inventory, HR and leave, payroll, alumni, voting, safeguarding, users and roles, settings, billing, privacy, integrations.
- [ ] API coverage update (C-EDU-062): also checked with a key now: hostels (rooms, beds, check in and out, incidents), transport (vehicles, routes, riders, ride logs), inventory (items, suppliers, stock moves), staff list, staff attendance, leave. Still to add: exams, grading and report cards, chat (metadata only), feed, marketplace, wallet, payroll, alumni, voting, safeguarding, users and roles, settings, billing, privacy, integrations.
- [ ] API coverage update (C-EDU-063): also checked with a key now: online exams (set, questions, schedule, extra time, marking, release), mark sheets (enter, submit, publish, correct), report cards (read; email blocked locally by mail). Still to add: competency (LSC) sheets and projects, chat (metadata only), feed, marketplace, wallet, payroll, alumni, voting, safeguarding, users and roles, settings, billing, privacy, integrations.
- [ ] API coverage update (C-EDU-064): also checked with a key now: feed (posts, comments, likes, reports, moderation), marketplace listings and orders (no money), polls and elections, alumni and transcript requests. Still to add: competency (LSC) sheets and projects, chat conversations (details only), wallet and payroll reads, settings and school years, privacy requests and breaches, users and roles (read only), integrations (read only), billing reads. Money steps wait on his answer (D-EDU-108).
- [ ] API coverage update (C-EDU-065): competency (LSC) sheets and projects now checked with a key. Still to add: chat conversations (details only), wallet and payroll reads, settings and school years, privacy requests and breaches, users and roles (read only), integrations (read only), billing reads. Money steps wait on his answer (D-EDU-108).
- [ ] API coverage update (C-EDU-066): school years, data protection records, people and roles (read only) and chat details now checked with a key. Still to add: money steps (he allowed them on 22 Dec), wallet and payroll reads, integrations and billing reads.
- [ ] API coverage update (C-EDU-067): money steps now on the API and checked with a key (buying and order steps, dispute decisions, wallets and top-ups, payroll, EDUCOM invoices and SMS credits). Every live module now has API methods except the parts kept off on purpose (D-EDU-108: account security and safeguarding notes) and parents' wallet controls (no parent keys). Still to check end to end once his accounts exist: mobile money prompts and SMS credit prices.
- [x] Wave 4 item 24, part 1: question bank (C-EDU-068), with API. Still in item 24: predicted scores and teacher insights; usage analytics; help centre; guided onboarding.
- [x] Wave 4 item 24, part 2: predicted scores and teaching insights (C-EDU-069), with API. Still in item 24: usage analytics, help centre, guided onboarding.
- [x] Wave 4 item 24 complete: question bank (C-EDU-068), predicted scores and teaching insights (C-EDU-069), setup checklist, help centre and usage analytics (C-EDU-070), each with API methods. Next: item 25 (follows, shares, trending topics, professional network).
- [x] Wave 4 item 25a: follows, shares and trending topics, with API (C-EDU-071). Next: 25b professional network for staff, with API.
- [x] Wave 4 item 25b: professional network for staff, with API (C-EDU-072). Wave 4 complete. Next: Wave 5 item 26 (marketplace depth, other subscription types, multiple currencies).
- [x] Wave 5 item 26a: seller tiers and digital items, with API (C-EDU-073). Next in item 26: promoted listings, cross-school selling and appeals, other subscription types, multiple currencies.
- [x] Wave 5 item 26b: promoted listings, with API (C-EDU-074). Next in item 26: cross-school selling and appeals, other subscription types, multiple currencies. (22 Dec 16:18 UTC: he said to run until every remaining feature is done, replacing the noon end.)
- [x] Wave 5 item 26c: appeals against marketplace dispute decisions, with API (C-EDU-075). Next in item 26: selling across schools, other subscription types, multiple currencies.
- [x] Wave 5 item 26d: selling across EDUCOM schools, with API (C-EDU-076). Marketplace depth is done. Next in item 26: other subscription types, multiple currencies.
- [x] Wave 5 item 26e: seller libraries for a person, department or whole school, with API (C-EDU-077). Next: course subscriptions (drip lessons), API subscriptions, multiple currencies.
- [x] Wave 5 item 26f: courses (self-paced, drip, cohort) with class joining, with API (C-EDU-078). Next: API subscriptions, multiple currencies.
- [x] Wave 5 item 26g: paid API plans with daily call limits, with API (C-EDU-079). Waiting on him: Developer and Business prices. Next: multiple currencies.
- [x] Wave 5 item 26h: schools in other currencies (KES, TZS, RWF, BIF, SSP), with API (C-EDU-080). Item 26 complete. Waiting on him: exchange rates if he wants EDUCOM-wide checks to cover non-UGX schools now. Next: item 27 (AI workspace, needs an AI provider) and onward.
- [x] Wave 5 item 30a: live class quizzes and solo practice from the question bank, with API (C-EDU-081). Next: 30b science simulations, 30c 3D charts and AR readiness.
- [x] Wave 5 item 30b: six science simulations with class activities, with API (C-EDU-082). Next: 30c 3D charts and AR readiness.
- [x] Wave 5 item 30c: 3D results chart, 3D molecule models and AR, with API (C-EDU-083). Item 30 complete. To check by eye: the 3D drawing on a computer and AR on an Android phone. Next: item 29.
- [x] Wave 5 item 29a: office suite (documents, spreadsheets with formulas, slides, sharing, versions), with API (C-EDU-084). Next: 29b code environment, 29c design tools, 29d pages builder.
- [x] Wave 5 items 29b and 29c: code environment (web page or JavaScript, sandboxed) and design tool (posters, certificates, slides), with API and export for every Office file (C-EDU-085). To check by eye: Run and dragging in a browser. Next: 29d pages builder with custom domains.
- [x] Wave 5 item 29d: school website builder with the school's own domain, with API (C-EDU-086). Item 29 complete. EDUCOM's part when a school adds a domain: set VERCEL_API_TOKEN and VERCEL_PROJECT_ID so domains connect by themselves, or add them by hand from School domains. Waiting to go live: Vercel's daily deploy limit. Next: item 31 (other languages and right-to-left scripts).
- [x] Wave 5 item 31, first step: languages for menus and frame (Kiswahili, French, Luganda, Arabic right to left), corrections page, with API (C-EDU-087). Still to do in item 31: page contents in other languages. Needs native speakers to check the drafts.
- [x] Wave 5 item 31, second step: sign-in page and parent and student portal in the other languages (C-EDU-088). Still English: other pages' contents, emails and SMS. Next: item 28 (email client; streaming and video).
- [x] Wave 5 item 28, first part: school mail inside EDUCOM, with API (C-EDU-089). Next: video lessons library.
- [x] Wave 5 item 28, second part: video lessons from links with watch tracking and API (C-EDU-090). Live streaming stays with Online classes (C-EDU-0xx earlier); next: item 27 (AI workspace) and item 32 (biometric attendance), built switched off.
- TASKS amendment for the C-EDU-090 line: live streaming is Online classes, C-EDU-060 (and earlier online-class changes).
- [x] Wave 5 item 27: AI workspace, built switched off, with API (C-EDU-091). His to decide before it can run: whether Claude is the provider (the default built in), the model, an Anthropic API key in Vercel's settings, and then switching it on at AI workspace switch and per school. Next: item 32 (biometric attendance devices).
- [x] Wave 5 item 32: attendance from biometric devices, with API (C-EDU-092). His to decide: which devices the schools will buy (decides whether a connector program is needed). All of Wave 5 is now built; what remains is releasing it once Vercel's daily limit clears.
- [x] 2026-12-22: all 32 items of the build sequence are built and live (Waves 1 to 5), each with API. Waiting on the founder: AI provider choice and key (then switch on at AI workspace switch and per school); attendance device models; native-speaker checks of the Swahili, French, Luganda and Arabic wording; Vercel API token and project id if domains should connect by themselves (otherwise EDUCOM staff connect them from School domains); plus the earlier list (MTN, Airtel and Africa's Talking sandbox keys, licensing route, plan prices and VAT, exchange rates, Google and Microsoft IDs, Uganda clearance). Before 1 January: make the repository private, replace shared passwords, remove test accounts, set EDUCOM_OWNER_EMAILS.
- [x] 2026-12-23: language switcher on every navbar (C-EDU-093). Offered next: translate the bodies of the features, pricing, download, developers and contact pages.
- [x] 2026-12-23: public page bodies translated (C-EDU-094). Still English: API reference, scope descriptions, form confirmation messages.
- [x] 2026-12-23: whole-app translation batch 1 (C-EDU-096): sign-in screens, account, dashboard, finance reports, audit log. Next: batch 2 (students, admissions, attendance).
- [x] 2026-12-23: whole-app translation batch 2 (C-EDU-097): students, admissions, attendance, import. Next: batch 3 (marks, exams, report cards).
- [x] 2026-12-23: whole-app translation batch 3 (C-EDU-098): gradebook, grading, exams, question bank, assignments, report cards, transcripts, promotion, curriculum, insights. Next: batch 4 (fees, payments, wallet, payroll).
- [x] 2026-12-23: whole-app translation batch 4 (C-EDU-099): fees, receipts, expenses, refunds, payout account, statements, tax, payroll, wallet, billing. Next: batch 5 (staff, HR and the rest).
- [x] 2026-12-23: whole-app translation batch 5a (C-EDU-100): HR, users, roles, settings, timetable, campuses, announcements, events, to-dos, library, hostel, transport, inventory, lab, chat, mail, feed, alumni, analytics, AI, help, portal, safeguarding, privacy, app frame. Next: batch 5b (platform pages, marketplace, online classes, workspace, website builder, voting, the rest) and help-guide bodies.
- [x] 2026-12-23: whole-app translation batch 5b (C-EDU-101): platform, marketplace, online classes, workspace, switches, voting, website, network, integrations, videos, support sign-in, moderation, API keys. Next: decide on the "some words are still in English" note; help guides, simulation descriptions and the whiteboard toolbar are still English.
- [x] 2026-12-23: whole-app translation batch 6 (C-EDU-102): help guides, simulations, 3D models, whiteboard, audit action names, status words; "still in English" note removed. Open: PDFs, Excel downloads, emails and SMS are English; native-speaker check of the four languages (his).
- [x] 2026-12-23: translation batch 7a (C-EDU-103): report card PDFs and report-card emails in the reader's language, Arabic right to left. Next: 7b Excel/CSV downloads, 7c emails, SMS and notifications.
- [x] 2026-12-23: translation batch 7b (C-EDU-104): finance report, statements and audit log downloads in the reader's language; official and machine-read files kept English. Next: 7c emails, SMS and notifications.
- [x] 2026-12-23: translation batch 7c (C-EDU-105): notifications, push, sign-in and security emails, website replies and parent SMS in each person's language; SMS credits counted as billed. Open: native-speaker check of all four languages (his); a school default language setting, if he wants one.
- [x] 2026-12-23: MCP server for AI agents (C-EDU-106): /api/mcp, 251 tools = every API method, Developers page setup, Features page lists everything live. Open: OAuth sign-in for claude.ai/ChatGPT connectors (his call); per-group write tests.
- [x] 2026-12-23: Claude sign-in for the MCP server (C-EDU-107): OAuth limited to claude.ai, consent page, keys revocable under Developer API; AI workspace "Use EDUCOM from Claude" card. Open: confirm with a real claude.ai connector on production.
- [x] 2026-12-23: unreadable warning and address boxes in Light mode fixed app-wide (C-EDU-108); no dark: classes, school sites always light.
- [x] 2026-12-25: chat filter endings and lost class picture (C-EDU-109). Open: one real class with real phones on mobile data; the owner's choice on the camera light and the screen-share slip (R-EDU-072); the "Live lesson check" workflow can't sign in, its saved demo password no longer matches (seen 14 Dec).

## 2026-12-27 · Security sweep (C-EDU-110)
- [x] Baseline security headers added and live (nosniff, Referrer-Policy, HSTS, X-Frame-Options). V-EDU-190.
- [ ] Add a tested Content-Security-Policy and a Permissions-Policy (camera/mic/location only where used) — their own change, after launch (R-EDU-073).
- [ ] Owner, before 1 Jan: make the repository private and turn on GitHub secret-scanning + Dependabot; replace the shared test passwords and remove test accounts; set EDUCOM_OWNER_EMAILS (carried from earlier).
- [ ] Owner's call: whether to fix the live-class camera light and screen-share-on-reconnect faults (R-EDU-072) before launch, with a real-phone test, or after.

## 2026-12-27 · CSP (C-EDU-111)
- [x] CSP added: safe core enforced, full policy report-only with /api/csp-report, Permissions-Policy set. V-EDU-191.
- [ ] Owner/next session: after a day of real use, read the runtime logs for [educom] csp_report lines; once only expected entries remain, move the report-only directives into the enforced Content-Security-Policy (one change in web/next.config.ts).
- [ ] Then harden script-src with nonces + 'strict-dynamic' to drop 'unsafe-inline' (R-EDU-073).

## 2026-12-27 · CSP decision (owner)
- Owner's word (2026-12-27): "Leave it in watch mode". The full CSP stays in report-only; do NOT move it to enforcing. Leave the enforced safe core as it is. Revisit only if the owner asks.

## 2026-12-29 · Portal features (C-EDU-112 onwards)
- [x] Coding practice (C-EDU-112).
- [ ] Competitions with stages and teams (C-EDU-113).
- [ ] Course progress and certificates (C-EDU-114).
- [ ] Ask a teacher, and feedback (C-EDU-115).
- [ ] After release: one class tries Python on real, low-cost phones over mobile data (R-EDU-075).

## 2026-12-29 · Portal features, progress
- [x] Competitions with stages and teams (C-EDU-113).

## 2026-12-29 · Portal features, progress (2)
- [x] Course progress and certificates (C-EDU-114).

## 2026-12-29 · Portal features, progress (3)
- [x] Ask a teacher, and feedback (C-EDU-115).
- [ ] Put C-EDU-112 to C-EDU-115 live: apply migrations 0072 to 0075 to production, then merge in that order. A backup branch of the production database was made at 05:54 UTC (backup-before-0072-portal-features-2026-12-29). Applying the first migration was stopped by a safety check, so it waits for the owner's yes.

## 2026-12-29 · Portal features, live
- [x] C-EDU-112 to C-EDU-115 are live with migrations 0072 to 0075 (V-EDU-196).
- [ ] Look at the four features while signed in to the live site, as a teacher and as a student.
- [ ] When app work starts again: find why the Android app sometimes stops after sign-in (V-EDU-054, V-EDU-197).

## 2026-12-29 · Office
- [x] Office's own menu, Word, Excel and PowerPoint files (C-EDU-130).
- [ ] Linking Office to Google Drive and GitHub, off until the owner's keys are in (C-EDU-131).
- [ ] Open one file of each kind in Microsoft Office (R-EDU-091).
- [ ] Noticed, not changed: text blocks on school websites use the same unstyled look the Office reading side had (headings and lists show as plain lines).

## 2026-12-29 · Linked accounts
- [x] Google Drive and GitHub linking built, off (C-EDU-131).
- [ ] Owner: say yes to migration 0076 on the live database (two empty tables), then release.
- [ ] Owner: make the Google and GitHub keys and put the six settings in Vercel. Then test the real sign-ins, the file list and a save (R-EDU-093).
- [ ] Owner or us: a public privacy policy page on educom.alfinega.com. EDUCOM has none, and Google wants its address before it shows EDUCOM's name and logo when people link.
- [ ] Help article for linking, once it is on.
- [ ] R-EDU-094: page content inside the two-step set-up redirect.

## 2026-12-29 · Linked accounts, live
- [x] Migration 0076 on the live database, on the owner's yes (V-EDU-223).
- [x] Release C-EDU-131, switched off (V-EDU-224).
- [ ] Owner: create the Google and GitHub keys and put the six settings in Vercel, then redeploy. After that, one real link and one real save of each kind.
- [ ] A public privacy policy page, which Google's review asks for.
## 2026-12-29 · Six additions (C-EDU-120 onwards)
- [x] Grade scales by class (C-EDU-120).
- [ ] Marks from Excel (C-EDU-121).
- [ ] Several weighted tests a term (C-EDU-122).
- [ ] Shared screens, view only, with an end date (C-EDU-123).
- [ ] EDUCOM's own video library (C-EDU-124).
- [ ] Lesson recording, built and switched off (C-EDU-125).
- [ ] Owner's choice: a fixed order for subjects on report cards (R-EDU-081).

## 2026-12-29 · Six additions, progress (2)
- [x] Marks from Excel (C-EDU-121).

## 2026-12-29 · Six additions, progress (3)
- [x] Several weighted tests a term (C-EDU-122).

## 2026-12-29 · Six additions, progress (4)
- [x] Shared screens, view only, with a last day (C-EDU-123).

## 2026-12-29 · Six additions, progress (5)
- [x] EDUCOM's own video library (C-EDU-124). For the owner: videos to fill it with.

## 2026-12-29 · Six additions, progress (6)
- [x] Lesson recording built, left switched off (C-EDU-125).
- [ ] Before it is ever switched on (owner): a private storage bucket and its cost, a written notice to parents and teachers, the number of days to keep, and one real lesson as a test.

## 2026-12-29 · Six additions, progress (7)
- [x] All six built, tested together on top of the Office release, and up as six draft pull requests, one for each, in order.
- [ ] Owner: say which may go live. Safe before 1 January: grade scales and marks from Excel (no database change). Better after: weighted tests (0077), shared screens (0078), video library (0079), recording (0080, stays off). Migrations must be applied before the code that uses them, in order, after a backup.

## 2026-12-29 · Six additions, live
- [x] All six are live (V-EDU-218). Lesson recording is there and switched off.
- [ ] Owner: say which old Neon backups may be deleted. All 10 branch places and the snapshot place are full, so the next migration can't have a fresh backup.
- [ ] Try each addition signed in on the live site, and marks from Excel with a real Excel file.
## 2026-12-29 · Portal features, repurposed for schools
- [x] Topic progress (C-EDU-117).
- [x] Subject practice in place of coding practice (C-EDU-118).
- [x] School competitions, any contest (C-EDU-119).

## 2026-12-29 · Consent forms and Office
- [x] Code files out of Office (C-EDU-132).
- [x] The six consent gaps (C-EDU-133).
- [ ] Owner's lawyer: check the consent wording (R-EDU-096).
- [ ] Owner: publish the privacy policy, then set PRIVACY_POLICY_PATH so the forms link to it.
- [ ] Schools: ask parents to answer under Consents in their portal.
## 2026-12-29 · Topic progress, Subject practice and School competitions, live
- [x] All three are live (V-EDU-201).
- [x] Amendment to "Owner: say which old Neon backups may be deleted": the owner said yes to the six of 21 December, and they are deleted (S-EDU-PRUNE-001).
- [ ] Each school: load its subjects' topics (Topic progress shows nothing until then) and add questions to the question bank (Subject practice shows nothing until then). Both are empty on the live database.
- [ ] Try the three signed in on the live site, and on real phones.
