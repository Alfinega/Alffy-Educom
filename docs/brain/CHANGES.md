# Changes

## C-EDU-001 · 2026-12-18 · Split-screen sign-in page with the site's navbar and footer
- Files: `web/src/app/login/page.tsx` moved to `web/src/app/(site)/login/page.tsx` and rewritten; `docs/brain/*` created.
- What: left panel (headline, four highlights, illustrative fee and SMS cards, who signs in, platforms, link to features); right panel (sign-in form unchanged in fields, names, autocomplete and action; session-ended notice; two-step hint; Book a demo box; dev-only demo hint).
- Auth behaviour: unchanged. Same `login` server action, same redirect to `/start` when already signed in, same `?ended=1` notice.
- Decisions: D-EDU-001 to D-EDU-004. Risks: R-EDU-001, R-EDU-002.
- Verification: see V-EDU-001 to V-EDU-004.

## C-EDU-002 · 2026-12-19 · Multi-campus and department records
- Files: `web/src/db/schema.ts` (campuses, departments; campus_id on memberships, streams, fee_items, hostels, routes), `web/drizzle/0016_multi_campus.sql` + `meta/0016_snapshot.json` + `_journal.json` (with backfill), `web/src/lib/campus-rules.ts` (pure rules), `web/src/lib/campuses.ts`, `web/src/lib/queries.ts` (streamsOf adds campus; streamLabel shows the campus when a school has more than one; campusesOf, departmentsOf; visibleStreamIds campus scope), `web/src/lib/fees.ts` (fee items per campus), `web/src/app/(app)/campuses/{page,actions}.tsx|ts` (new page), `web/src/app/(app)/fees/*` (campus on fee items), `web/src/app/(app)/settings/*` (campus when adding staff), `web/src/lib/nav.ts`, `web/scripts/seed.ts`, `web/tests/campus.test.ts`.
- Decisions: D-EDU-005 to D-EDU-009. Risks: R-EDU-004 to R-EDU-006. Verification: V-EDU-007 to V-EDU-013.

## C-EDU-003 · 2026-12-19 · School onboarding from the platform console
- Files: `web/src/lib/onboarding-plan.ts` (pure: levels, terms, starter departments and subjects, school codes), `web/src/lib/onboarding.ts` (createSchool, one transaction), `web/src/app/(app)/platform/{actions.ts,page.tsx}` ("Add a school" form, onboardSchool action), `web/tests/onboarding.test.ts`.
- No schema change. Decisions D-EDU-010 to D-EDU-012. Risk R-EDU-007. Verification V-EDU-014 to V-EDU-016.

## C-EDU-004 · 2026-12-19 · School billing with the five priced plans
- Files: `web/src/db/schema.ts` (subscription_plans, school_subscriptions, platform_invoices; enums subscription_status, platform_invoice_status), `web/drizzle/0017_school_billing.sql` (+ snapshot, journal; seeds the five plans, pilots existing schools), `web/src/lib/billing-rules.ts` (pure: periods, prices, limits, status), `web/src/lib/billing.ts` (plans, usage, limits, trial start, plan change, invoicing, payment recording, daily billing run, read-only), `web/src/app/(app)/platform/billing/*` (EDUCOM console page), `web/src/app/(app)/billing/page.tsx` (school's own page), `web/src/lib/auth.ts` (suspended school = read-only), plan limits in `students/actions.ts`, `import/actions.ts`, `settings/actions.ts`, trial start in `onboarding.ts`, nav items, `web/tests/billing.test.ts`.
- Decisions D-EDU-013 to D-EDU-017. Risks R-EDU-008 to R-EDU-010. Verification V-EDU-020 to V-EDU-025.

## C-EDU-005 · 2026-12-19 · Daily jobs, outage exam time, encrypted national IDs, stronger passwords
- Files: `web/vercel.json` (cron), `web/src/app/api/cron/daily/route.ts`, `web/src/lib/jobs.ts`, `web/src/lib/outages.ts`, `web/src/lib/exams.ts` (outageMinutes, reopensAfterOutage), `web/src/db/schema.ts` + `web/drizzle/0018_jobs_and_outages.sql` (service_outages, exam_outage_credits, answer-lock trigger exception), `web/src/app/(app)/platform/{actions.ts,page.tsx}` (record an outage), `web/src/components/quick-form.tsx` (datetime field), `web/src/lib/pii.ts`, `web/src/app/(app)/students/actions.ts` and `[id]/page.tsx` (sealed national ID), `web/src/lib/better-auth.ts` (12 characters, breach check), `web/src/app/account/{actions.ts,page.tsx}`, `web/src/app/(app)/settings/page.tsx`, `brain/src/schemas.ts` (temporary passwords 12), `web/tests/exams-outage.test.ts`.
- Decisions D-EDU-018 to D-EDU-021. Risks R-EDU-011 to R-EDU-013. Verification V-EDU-027 to V-EDU-031.

## C-EDU-007 · 2026-12-19 · Data protection records
- Files: `web/src/db/schema.ts` (data_requests, data_breaches, enums; school settings.privacy), `web/drizzle/0019_data_protection.sql` (+ snapshot, journal), `web/src/lib/privacy-rules.ts`, `web/src/app/(app)/privacy/{page.tsx,actions.ts}`, `web/src/lib/nav.ts`, `web/tests/privacy.test.ts`.
- Decision D-EDU-025. Verification V-EDU-036, V-EDU-037.

## C-EDU-010 · 2026-12-19 · Library and stores per campus
- Files: `web/src/db/schema.ts` (campus_id on books and inventory_items), `web/drizzle/0020_campus_library_stock.sql` (+ snapshot, journal; no backfill: existing rows stay shared), `web/src/lib/campus-rules.ts` (pickCampus), `web/src/lib/campuses.ts` (campusForRecord), `web/src/app/(app)/library/{page.tsx,actions.ts}`, `web/src/app/(app)/inventory/{page.tsx,actions.ts}`, `web/tests/campus.test.ts`.
- Stacked on C-EDU-007 (PR 64, migration 0019); this branch needs 0019 first. Decision D-EDU-027. Verification V-EDU-041, V-EDU-042.

## C-EDU-012 · 2026-12-19 · Encrypted chat with logged safeguarding access
- Approved by Mr. Mullo Nashiifu on 19 Dec 2026 ("Build it this way") on proposal P-EDU-001.
- Files: `web/src/lib/e2e/crypto.ts` (browser key handling), `web/src/lib/e2e/rules.ts` (access and missing-copy rules), `web/src/lib/e2e/vault.ts` (device key cache), `web/src/lib/e2e/server.ts` (case chats), `web/src/app/(app)/chat/e2e.ts` (server actions), `web/src/app/(app)/chat/[id]/{page.tsx,secure-chat.tsx}`, `web/src/app/(app)/chat/{page.tsx,actions.ts}`, `web/src/components/chat-keys.tsx` (passcode and key holders), `web/src/app/(app)/safeguarding/{page.tsx,[id]/page.tsx,[id]/case-chats.tsx}`, `web/src/app/(app)/platform/page.tsx`, `web/src/db/schema.ts` + `web/drizzle/0021_encrypted_chat.sql` (chat_identities, conversation_keys, safeguarding_keys, chat_key_holders, platform_chat_key, chat_access_requests, chat_access_log; key_version on conversations and messages), `web/tests/e2e-crypto.test.ts`, `web/tests/e2e-rules.test.ts`.
- Stacked on C-EDU-010 (PR 67) for migration order 0019, 0020, 0021. Decision D-EDU-029. Risks R-EDU-017 to R-EDU-021. Verification V-EDU-045 to V-EDU-047.
## C-EDU-011 · 2026-12-19 · Printable fee receipts and receipt layout settings
- Files: `web/src/lib/receipt-rules.ts` (pure: layout defaults, prefix check, totals as at each receipt), `web/src/app/(app)/fees/receipt/[id]/page.tsx` (new printable receipt), `web/src/app/(app)/fees/page.tsx` (receipt number links to it), `web/src/app/(app)/portal/page.tsx` (parents see their child's receipts), `web/src/app/(app)/settings/{actions.ts,page.tsx}` (Receipts section, saveReceiptSettings), `web/src/db/schema.ts` (settings.receipt type), `web/tests/receipt.test.ts`.
- No migration. Decision D-EDU-028. Verification V-EDU-043, V-EDU-044.
## C-EDU-009 · 2026-12-19 · Carry-over policy for promotion
- Files: `web/src/db/schema.ts` (promotion.carryOverMax, PromotionResult.carried), `web/src/lib/grading.ts` (promotionDecision), `brain/src/schemas.ts` (carryOverMax 0 to 5), `web/src/app/(app)/settings/{actions.ts,page.tsx}` (field), `web/src/app/(app)/promotion/{page.tsx,actions.ts}` (rule text, "Carries …" under the decision, carried list dropped when an override changes the decision), `web/tests/grading.test.ts`.
- No migration (settings are JSON; missing value = 0 = off). Decision D-EDU-026. Risk R-EDU-016. Verification V-EDU-039, V-EDU-040.
## C-EDU-008 · 2026-12-19 · Hostels and transport by campus; department picker
- Files: `web/src/app/(app)/hostel/{page.tsx,actions.ts}`, `web/src/app/(app)/transport/{page.tsx,actions.ts}` (campus on new hostels and routes; campus-bound staff see their campus's and shared ones), `web/src/app/(app)/settings/{page.tsx,actions.ts}` (department suggestions from the department list; a new name typed when adding a person becomes a department record).
- Closes R-EDU-005 for hostels and routes (library, inventory and payroll have no campus yet) and R-EDU-006. Verification V-EDU-038.
## C-EDU-006 · 2026-12-19 · MTN MoMo, Airtel Money and Africa's Talking behind configuration
- Files: `web/src/lib/providers.ts` (MTN and Airtel adapters, status checks, phone formats), `web/src/lib/payment-results.ts` (apply, verify, reconcile), `web/src/app/api/payments/{mtn,airtel}/callback/route.ts`, `web/src/lib/messaging.ts` (Africa's Talking SMS, SMTP email), `web/src/lib/jobs.ts` (mobile money reconciliation), `web/.env.example`, `web/tests/providers.test.ts`.
- No schema change. Decisions D-EDU-022 to D-EDU-024. Risks R-EDU-014, R-EDU-015. Verification V-EDU-032 to V-EDU-035.

## C-EDU-013 · 2026-12-19 · Payroll totals by campus
- Files: `web/src/lib/payroll-campus.ts` (new: totals per campus from payslips), `web/src/app/(app)/payroll/page.tsx` (a "By campus" table on a run when the school has more than one campus, with a filter `?campus=` to list one campus's staff), `web/tests/payroll-campus.test.ts`.
- The payroll run stays school-wide: one approval and one bank file per month. Campus comes from each staff member's membership; staff with no campus show under "Every campus".
- No schema change. Decision D-EDU-030. Closes the payroll part of R-EDU-005. Verification V-EDU-051. Put live under the owner's overnight go-ahead of 19 Dec 2026 ("auto drive till tomorrow all changes").

## C-EDU-014 · 2026-12-20 · School events calendar
- Files: `web/src/lib/events.ts` (new: Kampala day rules, weekly and monthly repeats, month grid, who sees an event), `web/src/lib/school-events.ts` (new: viewer scope, who an event is for, in-app notices), `web/src/app/(app)/events/{page.tsx,actions.ts,forms.tsx}` (calendar month view, next 60 days, add, cancel, "will you come" answers), `web/src/lib/jobs.ts` (day-ahead reminders in the nightly run), `web/src/lib/nav.ts` (Community > Events calendar), `web/src/components/quick-form.tsx` (time field), `brain/src/schemas.ts` (eventSchema), `web/src/db/schema.ts` + `web/drizzle/0022_school_events.sql` (school_events, event_rsvps, event_reminders), `web/tests/events.test.ts`.
- Term start and end dates from the active year show on the calendar. Notices are in the app only (no SMS or email). Decision D-EDU-031. Verification V-EDU-053. Schema change: migration 0022 must be applied on the live database (after a Neon backup branch) before merging.

## C-EDU-015 · 2026-12-21 · Marking rubrics for assignments
- Files: `web/src/lib/rubric.ts` (new: read a typed rubric, top total, score from chosen levels), `web/src/app/(app)/assignments/{actions.ts,page.tsx,rubric-view.tsx,[id]/page.tsx}` (optional rubric when setting work; teacher marks by picking a level per criterion; students see the rubric before handing in and their chosen levels after marking), `web/src/db/schema.ts` + `web/drizzle/0023_assignment_rubrics.sql` (assignments.rubric, submissions.rubric_picks), `web/tests/rubric.test.ts`.
- With a rubric, the mark is the sum of the chosen levels and "marked out of" is the rubric's top total; a typed score is ignored. Assignments without a rubric work as before. Decision D-EDU-032. Verification V-EDU-056. Schema change: migration 0023 (two nullable columns) applied live after a backup.

## C-EDU-017 · 2026-12-21 · Notification settings
- Files: `web/src/lib/notice-topics.ts` (new: 8 topics, the on/off rule), `web/src/lib/notify-events.ts` (every school notice now carries a topic; people who switched a topic off are left out), `web/src/lib/school-events.ts` (events topic), `web/src/app/account/{page.tsx,actions.ts}` (Notifications section with a box per topic), `web/src/db/schema.ts` + `web/drizzle/0024_notice_settings.sql` (users.muted_topics, empty by default), `web/tests/notice-topics.test.ts`.
- Topics: announcements, events, results, attendance, fees, learning, chat, leave. Notices with no topic (account safety, sanctions, approvals waiting) always arrive. In-app only; SMS and email are untouched. Decision D-EDU-034. Verification V-EDU-059.

## C-EDU-018 · 2026-12-21 · Curriculum foundation: curriculum per class level, NCDC subject list, LIN and UNEB numbers
- Files: `web/src/lib/curriculum.ts` (new, pure: curriculum choices, NCDC lower secondary list, catalogue plan, identifier checks), `web/src/app/(app)/curriculum/{page.tsx,actions.ts,level-form.tsx}` (new page "Curriculum and subjects": curriculum per level, put S1–S4 on the LSC, add the NCDC list, add and edit subjects with UNEB code and compulsory/elective fields, UNEB centre numbers for the school and campuses), `web/src/app/(app)/students/{actions.ts,[id]/page.tsx}` (LIN and UNEB index number on the student record), `web/src/app/(app)/reports/{page.tsx,[studentId]/page.tsx}` (no position, GPA or grade for LSC classes; LIN on the card), `web/src/lib/queries.ts` (streamsOf returns the level's curriculum), `web/src/lib/onboarding.ts` (new schools: O-Level on LSC, starter subjects get catalogue fields), `web/src/lib/nav.ts` (Teaching > Curriculum and subjects), `web/src/db/schema.ts` + `web/drizzle/0025_curriculum_foundation.sql` (enum curriculum_model; levels.curriculum; subjects.uneb_code, lsc_compulsory_lower, lsc_compulsory_upper, lsc_elective_group with a check; students.lin, uneb_index_no with partial unique indexes; schools and campuses uneb_centre_no), `web/tests/curriculum.test.ts`.
- Gap-list items covered: 1 (curriculum per level), 2 (subject catalogue, without UNEB codes), 5 (identifiers), and the "no ranking" part of 10 for reports.
- Decisions D-EDU-035 to D-EDU-039. Risks R-EDU-024 to R-EDU-026. Verification V-EDU-062 to V-EDU-064. Schema change: migration 0025 (additive; defaults only) must be applied on the live database after a Neon snapshot, at the owner's go-ahead.

## C-EDU-019 · 2026-12-21 · Zod on every server input
- Owner's ask: "i need zod on everything". Most input was already checked with Zod; this closes the rest so no server action or API route reads a raw form field, query value or JSON body.
- Files: `web/src/lib/form.ts` (new Zod readers: `readForm`, `tryReadForm`, `readField`, and field pieces `flag`, `formId`, `optionalId`, `text`, `isoDate`, `many`), every server action file that still used `fd.get()` (account, login, fees, events, settings, students, curriculum, grading, promotion, import, exams, assignments, online classes, wallet, market, feed, voting, privacy, safeguarding, impersonation, users, switches, transport, campuses, library, inventory, hostel, announcements), `web/src/app/(app)/chat/e2e.ts` (key scope, key version, sealed message), `web/src/app/(app)/exams/actions.ts` (focus-lost count), API routes `payments/{mtn,airtel}/callback`, `payroll/[runId]`, `updates/{manifest,web}`, `web/src/lib/app-updates-manifest.ts` (`runtimeVersion`), `web/tests/form-zod.test.ts`.
- Behaviour is unchanged for real forms. A tampered post (a non-id where an id belongs, an unknown choice) is now refused by Zod before it reaches the database instead of failing there: form actions show the form error, quiet actions (cancel, remove, RSVP, switch school) ignore it as before, the payroll file answers 404. No schema change. Verification V-EDU-066.
