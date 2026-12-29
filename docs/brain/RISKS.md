# Risks

## 2026-12-18
- R-EDU-001 The sign-in page now renders inside the public site layout, which calls `getCtx()` once more per request (layout + page). Small extra cost; same call the site pages already make.
- R-EDU-002 The site header shows "Sign in" and "Book a demo" on the sign-in page itself; harmless but slightly redundant.
- R-EDU-003 (carried from the design brain) The repository is public.

## 2026-12-19 · C-EDU-002
- R-EDU-004 Migration 0016 must run on the live database before (or with) the deploy that ships this code; the code reads streams.campus_id and the campuses table. Revert: roll back the deploy; the new columns are nullable and harmless to the old code.
- R-EDU-005 Campus scope covers class lists (students, attendance, reports, API) through visibleStreamIds. Modules that list by school only (transport, hostel, library, inventory, payroll) do not yet filter by the new campus_id on hostels and routes; a campus-bound admin still sees the whole school there.
- R-EDU-006 Department text and the departments table can drift if someone types a new department name when adding a person; the campuses page lists records only. Follow-up: pick departments from the list when adding people.
- R-EDU-003 (still open) The repository is public. Nothing from the confidential spec is committed; brain entries describe decisions in my own words.

## 2026-12-19 · C-EDU-003
- R-EDU-007 The temporary password appears once on the console screen; if the System Admin loses it they reset it from Users. It is never stored in plain text or written to the audit log.

## 2026-12-19 · C-EDU-004
- R-EDU-008 The daily billing run only happens when someone presses "Run billing now" until the scheduler is built (next change). Until then no school is suspended or auto-invoiced by itself.
- R-EDU-009 Plan prices and limits are placeholders taken from the spec's ranges at 3,700 UGX per USD; confirm before invoicing a real school.
- R-EDU-010 A Ugandan VAT (18%) treatment of EDUCOM's invoices is not modelled; amounts are totals. Confirm with an accountant before the first real invoice.
- R-EDU-004 applies again: migration 0017 must run on the live database before the deploy that ships this code.

## 2026-12-19 · C-EDU-005
- R-EDU-011 The cron needs CRON_SECRET set in the Vercel project (Production) before it does anything; without it every call gets 401 and nothing runs.
- R-EDU-012 Settlements now get scheduled daily by the job (the payout itself is still released by EDUCOM by hand, sandbox). Before real money, confirm the next-working-day rule (decision 14).
- R-EDU-013 An outage recorded long after it ended can reopen an attempt whose extended deadline has already passed; the next run submits it again with the same answers. Record outages promptly.
- R-EDU-017 · 2026-12-19 · The content filter runs in the sender's browser, so a modified client could skip it or skip reporting a flag; the server can't read encrypted text to check. Open.
- R-EDU-018 · 2026-12-19 · EDUCOM stores passcode-locked private keys; someone with the database could try guessing weak passcodes offline. Mitigation: 10-character minimum and PBKDF2 with 600,000 rounds. Open.
- R-EDU-019 · 2026-12-19 · Removing someone from a chat doesn't start a new key version; the server still stops them fetching messages, but the key they held isn't replaced. Open.
- R-EDU-020 · 2026-12-19 · If every holder of a school's safeguarding key forgets their passcode, the school loses access until a System Master (platform key) re-issues copies; no screen for that re-issue yet. Encryption starts only after EDUCOM creates the platform key and the school creates its key. Open.
- R-EDU-021 · 2026-12-19 · Not tested in a real browser (no browser in the build sandbox): passcode screens, device key cache and the chat screen were checked by build, type checks and HTTP page loads only. Open.
- R-EDU-016 · 2026-12-19 · Carried subjects are recorded on the promotion only; nothing yet schedules or tracks the resit next year, so a school must follow them up by hand. Open.
- R-EDU-005 (update, C-EDU-008) Hostels and routes now follow campus scope. Library, inventory and payroll still list the whole school for a campus-bound admin.

## 2026-12-19 · C-EDU-006
- R-EDU-014 The adapters follow the providers' published APIs but have only been run against a local stand-in, not the real MTN, Airtel or Africa's Talking sandboxes. Test with sandbox keys before production keys.
- R-EDU-015 Real collections need EDUCOM's licensing route (decision 14, Bank of Uganda). Until then, keep production keys out of Vercel.
- R-EDU-003 (still open) The repository is public; provider keys live only in Vercel environment variables, never in the repo.
- R-EDU-005 (update, C-EDU-013) Payroll now shows totals and staff per campus on each run. A campus-bound admin with payroll access still sees the whole school's payroll, on purpose (D-EDU-030).
- R-EDU-022 Shared test passwords and test accounts (@demo.educom.test, @educom.test) exist on the live database for development. They must be replaced or removed before the planned full go-live on 1 Jan 2027.
- R-EDU-023 · 2026-12-21 · The Neon project has reached its branch limit, mostly backup branches made before each migration (br-cold-moon, br-bitter-violet, br-misty-mouse, br-silent-resonance, br-patient-base, br-plain-pond and older ones). New backups now use Neon snapshots. Deleting old backup branches is the owner's call. Open.
- R-EDU-023 (closed 2026-12-21) The owner had all 9 old backup branches deleted (V-EDU-061). The only point-in-time copy left is snapshot snap-still-dew-bblskvfs (before 0024); the next live migration makes a new snapshot first. Restoring to a state before 21 Dec 07:46 UTC is no longer possible except through Neon's own history window.

## 2026-12-21 · C-EDU-018
- R-EDU-024 The NCDC subject list and the "one RE subject" rule come from the 2019 framework as summarised in the research; later Ministry circulars may differ. The list is editable and nothing enforces subject loads yet (step 2).
- R-EDU-025 On LSC classes the grading sheet still shows A to F grades to teachers and the parent portal still lists recent letter grades; promotion still uses the pass mark. These move with the new gradebook (step 3).
- R-EDU-026 The held transcript branch (educom/transcripts, C-EDU-016) edits the same report pages; merging it later needs a careful merge and its own LSC rework (step 4).
- R-EDU-004 applies again: migration 0025 must run on the live database before the deploy that ships this code.

## 2026-12-21 · C-EDU-021
- R-EDU-027 The sheet layout (one row per outcome, k/u/s/v/gs types) follows NCDC's syllabus layout as described in the research, not an official NCDC file; schools' own syllabus files will need copying into the template. Confirm with a school before 1 Jan.
- R-EDU-028 Electives are recorded but not yet used: timetabling, the gradebook (step 3) and the UNEB pack (step 5) don't read them yet. A learner with no electives is simply "Not chosen".
- R-EDU-029 Electives page lists learners by the active academic year's enrolment; if a school has no active year it shows none. Promotion from S3 to S4 keeps the electives (they belong to the learner, not the class).
- R-EDU-004 applies again: migration 0026 must run on the live database before the deploy that ships this code.

## 2026-12-21 · Password reset
- R-EDU-030 Every live account, including the system_master, system_admin and system_operator accounts, now shares one password known to the owner. Only master@educom.test has TOTP on. Anyone who learns that one value can sign in to any of the other 20 accounts. Per R-EDU-022 these must be replaced (or the accounts removed) before the 1 Jan 2027 go-live; turning on TOTP for the system accounts would reduce the risk now. To undo the reset, copy accounts.password back from backup branch br-old-meadow-bbvev2ba.

## 2026-12-21 · C-EDU-023
- R-EDU-031 The 0–3 bands and the scaling of raw marks come from press reports and a sample report card, not NCDC's assessment guidelines. Check with a school before 1 Jan; the bands live in one file (`web/src/lib/lsc-scores.ts`).
- R-EDU-032 Promotion still uses marks and the pass mark; for LSC classes it has no marks to use. Promotion for S1–S3 on the LSC should become a school policy (gap item 10); until then promote LSC learners by hand.
- R-EDU-033 Report cards and the parent portal don't show competency scores yet (step 4, next).
- R-EDU-004 applies again: migration 0027 must run on the live database before the deploy that ships this code.

## 2026-12-21 · C-EDU-024
- R-EDU-034 A transcript year is shown the LSC way or the marks way by the level's curriculum today, not when the year was taught. A school that switched S1–S4 to the LSC after a year of marks will see that older year without marks. Add a per-year curriculum record if a school needs both.
- R-EDU-035 The card's layout follows a widely shared sample report card and press reports, not an official NCDC template (none found). Check with a school before the first Term 1 2027 reports; the layout is one file (`lsc-card.tsx`).
- R-EDU-036 UNEB grades are typed by hand from UNEB's release; there is no import from UNEB's results file yet (format not known). A typo is caught only by the warnings and the audit log.
- R-EDU-004 applies again: migration 0028 must run on the live database before the deploy that ships this code.

## 2026-12-21 · C-EDU-025
- R-EDU-037 UNEB's upload format comes with its offline capture software and isn't public, so the CSV is EDUCOM's layout (one line per candidate and subject). A school still has to type or paste into UNEB's software, and UNEB may want a "subject achievement score" EDUCOM doesn't keep. Get UNEB's capture template from a school and match it.
- R-EDU-038 A learner who moved class during the year appears in the class they were enrolled in; the pack reads only that class's sheets.
- R-EDU-039 Reminders reach Institution Admins in the app only (no SMS or email), and only if a school has entered its deadlines.
- R-EDU-004 applies again: migration 0029 must run on the live database before the deploy that ships this code.

## 2026-12-21 · C-EDU-027
- R-EDU-040 System Operators (ranked 80) can now add Institution Admins and other school roles in any school, which is more power than their read-only console role had. It follows the owner's rule literally; tighten it if operators should only load data (for example only Data Entry operators, or staff and students only). Owner to confirm.
- R-EDU-041 A System Master can add another System Master. Spec 3.1 expects two Masters for level 0 switches, but more than two widens who holds the platform key. Owner to confirm.
- R-EDU-042 Many Ugandan secondary students have no email, and a student sign-in needs one (D-EDU-068). Usernames or school-issued addresses are not built.
- R-EDU-043 Plan limits on staff and students are placeholders until the owner confirms plan prices and limits (R-EDU-009); Add user enforces whatever the school's plan row says, and nothing when a school has no plan row.

## 2026-12-21 · C-EDU-028 (amendment, append-only)
- R-EDU-040 resolved by D-EDU-070: System Operators can no longer add Institution Admins.
- R-EDU-041 resolved by D-EDU-070, with a follow-up: only the owner's account adds System Masters, but EDUCOM_OWNER_EMAILS is not yet set on Vercel, so until it is, no one can add a System Master in the app. Setting it needs the owner's EDUCOM sign-in email.
- R-EDU-044 · 2026-12-21 · EDUCOM's database is hosted outside Uganda (Neon, us-east-1). A parent who withdraws cross-border storage consent can't be fully honoured until there is in-country or regional hosting; the school's data protection officer has to answer each such request. Open.

## 2026-12-22 · C-EDU-029 and C-EDU-030 go-live
- R-EDU-045 · 2026-12-22 · The Neon project allows one snapshot and it is in use (snap-still-dew-bblskvfs, before 0024, 21 Dec). No new snapshot or branch could be made before 0030 and 0031, and a pg_dump from this sandbox was refused, so the only fallback for these two migrations is Neon's 6-hour point-in-time restore to 2026-12-22 06:59:56 UTC (LSN 0/3777F40), which lapses about 12:59 UTC on 22 Dec. Both migrations are additive (a new table; triggers on audit_logs). Before the next live migration, the owner decides whether to replace the old snapshot. Open.
- R-EDU-045 (closed 2026-12-22) The owner chose "Replace it" (07:09 UTC). The 21 Dec snapshot snap-still-dew-bblskvfs was deleted and snap-noisy-wind-bbihcwyb made at LSN 0/3777F40 (06:59:39 UTC), before migrations 0030 and 0031 (V-EDU-108). The project still allows one snapshot, so each later live migration replaces it.

## 2026-12-22 · C-EDU-031 (amendment, append-only)
- R-EDU-032 resolved by C-EDU-031: new-curriculum classes are promoted by the school's policy (D-EDU-073).
- R-EDU-016 resolved by C-EDU-031: carried subjects become resits that the school follows up on Promotion > Carried subjects to resit.
- R-EDU-046 · 2026-12-22 · The new-curriculum default rule ("everyone moves up") is an assumption with no NCDC source. If NCDC or a school's policy says otherwise, the school switches to the levels rule in Settings. Open.

## 2026-12-22 · C-EDU-032
- R-EDU-009 and R-EDU-010 (amendment): the place to enter final prices and VAT now exists; the figures themselves are still the owner's to set.
- R-EDU-047 · 2026-12-22 · Some module actions (for example announcements, grading) are refused through permissions, others (assignments, exams, online classes, SMS, email) through assertFeature; a page or action that checks neither stays reachable by direct link when its module is left out. Gating was checked on the library, chat and feed pages; other modules rely on the same code. Open.

## 2026-12-22 · C-EDU-033
- R-EDU-048 · 2026-12-22 · Cross-school alerts cover student records on the student page and the API only. A blocked id of another type (an invoice, a payslip) is still refused but not reported. Open.

## 2026-12-22 · Second password reset
- R-EDU-049 Updates R-EDU-030: now no account has two-step sign-in, and all 21 share one known password, until the masters and admin enrol a new authenticator (the app requires it for system_master and system_admin at their next sign-in). Replace or remove the test accounts before the 1 Jan 2027 go-live (R-EDU-022). Undo: copy accounts.password and two_factors back from br-square-bird-bbq15ijn.

## 2026-12-22 · C-EDU-045
- R-EDU-050 · 2026-12-22 · Withholding is worked out from the school's own rate and threshold; EDUCOM doesn't know URA's current rules, which suppliers must be taxed, or when the tax is due. A wrong figure in Settings gives wrong amounts until it is corrected (past expenses keep the rate they were recorded with). EDUCOM doesn't file returns or issue withholding certificates. Open.

## 2026-12-22 · C-EDU-046
- R-EDU-051 · 2026-12-22 · Receipt check codes are made with BETTER_AUTH_SECRET. If that secret is ever changed, every code already printed stops matching on the Check a receipt page (the receipts themselves are unaffected). Change it only with that in mind, or give receipt codes their own secret first. The public page has no rate limit; guessing a code is not practical, but heavy automated use would only show up in Vercel's logs. Open.

## 2026-12-22 · C-EDU-047
- R-EDU-052 · 2026-12-22 · Until the SMS price and bank details are entered on Platform billing (owner's decision), schools can't buy SMS credits and must ask EDUCOM to give them. If staff mark an invoice paid by hand while a mobile money payment for it is also waiting, and the network later confirms that payment too, the invoice stays paid once but EDUCOM has the money twice and must refund it by hand; the payment shows as paid in Billing. Mobile money in the app was tested only against a stand-in for MTN's API, not MTN itself. Open.

## 2026-12-22 · C-EDU-048
- R-EDU-053 · 2026-12-22 · Every school now needs a checked payout account before EDUCOM can release its next payout; none has one yet, so payouts wait until each school asks and EDUCOM checks. The identity check is manual and as good as the person doing it. Uganda is not marked cleared, so once MTN or Airtel keys are set, fee and wallet payments stay in sandbox mode until a System Master records the licence or partner route. The change-of-account email goes to the school's address on EDUCOM; if that is wrong or unread, only the in-app notice warns other admins (none in a school with one admin). Open.

## 2026-12-22 · C-EDU-049
- R-EDU-054 · 2026-12-22 · The rules are a starting set, not a full monitoring programme, and the limits are not legal thresholds; EDUCOM's compliance adviser should set them before real money flows. Card payments, marketplace sales and payouts aren't covered yet. The rules only see a payer's phone where one was recorded (cash payments usually have none). Open.

## 2026-12-22 · C-EDU-050
- R-EDU-055 · 2026-12-22 · Email sign-in is only as safe as the person's mailbox: whoever controls an inbox can sign in to an account without two-step sign-in. That is why it is refused for anyone with two-step sign-in or a role that requires it. Better Auth's own request limits don't apply to EDUCOM's server actions (this was already true of password sign-in), so the email pages use their own limits; password sign-in still relies on the account lockout. Open.

## 2026-12-22 · C-EDU-051
- R-EDU-056 · 2026-12-22 · If EDUCOM ever moves to another domain, passkeys made for educom.alfinega.com stop working there and people fall back to their password. Passkey sign-in has no failed-attempt lockout of its own (there is nothing to guess; each try needs the device), only the 30-per-network limit in 15 minutes. Upgrading Better Auth from 1.7.30 to 1.7.31 came with the plugin; the full test suite and the sign-in flows were re-run. Open.

## 2026-12-22 · C-EDU-052
- R-EDU-057 · 2026-12-22 · Usernames are predictable (school code and admission number), so the password is the only secret: starting passwords are random 12 characters, sign-in has the usual lockout and limits, and they must be changed at first sign-in. Printed class lists hold working passwords until each student signs in, so schools must hand them out privately; the page says so. Staff who used to see the whole medical record or the NIN now see only allergies; a school that wants its nurse to see medical records puts them in a "Health" department. The mobile app's sign-in still asks for an email; students without one sign in on the web for now. Open.

## 2026-12-22 · C-EDU-053
- R-EDU-058 · 2026-12-22 · QR codes can be relayed: someone can show a person a QR code from their own computer and ask them to scan it. The approval page names the computer's device and address and warns against approving codes someone sent, and every approval is audited, but a person who ignores the warning lets that computer in. Open.

## 2026-12-22 · C-EDU-054
- R-EDU-059 · 2026-12-22 · A school's whole network often shares one public address, so 20 wrong passwords in 15 minutes from a school (say a class all mistyping) can block that school's address for an hour; staff can lift it on Sign-in security. Locations from network addresses are rough in Uganda, so impossible-travel alerts may be false; they only inform. Clearing cookies makes a device look new again. Open.

## 2026-12-22 · C-EDU-055
- R-EDU-060 · 2026-12-22 · Erasure isn't undoable after 30 days, by design; two admins at the same school could agree to recover a record that should have stayed erased, which the audit log shows. Students being erased are hidden from the main student list and their enrolments are closed, but other lists that read students directly may still show the name until the wipe. Old database restore points still hold erased data until Neon's history window passes; deletion requests should say so. The break-glass window depends on the owner editing a Vercel variable and redeploying. Open.

## 2026-12-22 · C-EDU-056
- R-EDU-061 · 2026-12-22 · Age ratings rely on the date of birth the school entered and on authors choosing a rating; an adult who rates something "Everyone" that isn't is caught only by reports and moderators. Plagiarism checks compare at most 600 answers from the last year in the same subject, so very large schools may miss older matches, and shared quotations or set texts can score high: teachers must read before acting. An item can be appealed only once. Open.

## 2026-12-22 · C-EDU-057
- R-EDU-062 · 2026-12-22 · Webhook retries run when the school's next event happens and in the daily job, so a retry can be late by up to a day on a quiet school. A provider key made before a scope is withdrawn from the provider keeps the scopes it was given until the school reconnects (suspension stops it entirely). The government channel relies on staff checking each legal basis; the app records but can't judge it. A successful delivery to a real outside address was not tested locally, because this test machine can't reach the internet directly. Open.

## 2026-12-22 · C-EDU-058
- R-EDU-063 · 2026-12-22 · Push notices appear on lock screens, so a notice title (for example "Payment received") can be read by someone holding the phone; people can turn push off per device. Online status updates through the bell's polling, so it can lag by its interval. iPhones get web push only when EDUCOM is added to the home screen. Open.
- R-EDU-064 · 2026-12-22 · Phone locations can be faked with developer tools or apps, and indoors they can be off by tens of metres; the check raises the bar but doesn't prove presence, and teachers keep the final say. A student who is signed out when they scan has to sign in and scan again (sign-in doesn't return to the check-in page). The teacher's own position is stored with the register while it is kept. Open.
- R-EDU-065 · 2026-12-22 · Breakout rooms rely on each device asking for the right sound; the server refuses sound from another room, but a device that already receives someone keeps it for a few seconds after a move until its next check-in. Video and sound in rooms were checked only through the rules (no video service on the local copy). API keys can only be made by school admins, so the to-do API today serves admins' own lists. Open.
- R-EDU-066 · 2026-12-22 · Reading back what an API call made (assignments, books, loans) can pick the wrong row if the same key's owner makes the same kind of record twice in the same second through two calls at once; the record itself is always right, only the echoed id could be the twin's. The loan list's total ignores a librarian's campus limit (the rows respect it). Open.
- R-EDU-067 · 2026-12-22 · Saving marks over the API for students whose marks are already published answers 200 with "Saved 0 marks" (the screen does the same: published marks change only through a correction); a client must read the note or the returned rows. Report cards over the API give the Lower Secondary content as a JSON string, not typed fields. Emailing report cards couldn't be run end to end locally (no mail service). Open.
- R-EDU-068 · 2026-12-22 · The alumni screen's own "decide transcript" says "Marked as issued" even for an id that doesn't exist or a request already decided (the API checks both first; the screen only shows real rows, so it isn't reachable by clicking). Listing the alumni over the API reads all of a school's alumni and pages in memory, fine for hundreds, slow for many thousands. Open.
- R-EDU-069 · 2026-12-22 · A key with a money scope can spend the key owner's wallet, confirm top-ups and approve payroll without anyone at a screen; the second approver rule and the audit log are the checks. Schools should give money scopes only to keys that need them and keep those keys short-lived. Paying EDUCOM invoices and mobile money top-ups over the API weren't run end to end locally (no network sandbox keys, no SMS price set). Open.
- R-EDU-070 · 2026-12-22 · Reference exchange rates are typed in by a System Master and not fetched; stale rates make money-laundering checks for non-UGX schools too strict or too loose. The billing page shows the date they were set. (C-EDU-080)
- R-EDU-071 · 2026-12-25 · The filter is a net with holes: see D-EDU-145 for what still gets through. It now stops more messages, so a school may see a few more blocked ones; the safeguarding queue shows them. Reading very long text without spaces is slow because of the email pattern (about 100,000 characters took many seconds before this change too); the class chat's limit is 500. Open. (C-EDU-109)
- R-EDU-072 · 2026-12-25 · While a teacher's camera is "off" the device's camera stays on and sends black, so its light stays lit; a teacher may think they are seen. And if the connection drops at the very moment "Share screen" is pressed, the screen can be sent after the reconnect while the button says it isn't. Both seen while testing, neither changed. Open. (C-EDU-109)

## 2026-12-27 · C-EDU-110 (security sweep)
- R-EDU-073 · 2026-12-27 · No application Content-Security-Policy or Permissions-Policy yet. The four baseline headers are in, but a CSP (to blunt any future XSS) and a Permissions-Policy (to limit camera, microphone and location to where they're used) still need a tested change, because the app relies on inline scripts, Babylon 3D, live-class media and camera/mic/location. Open.
- Confirmed and still open, owner's to decide (not code bugs): the repository Alfinega/Alffy-Educom is public, with GitHub secret-scanning and Dependabot off (R-EDU-003); every live account shares one known password and none has two-step on (R-EDU-022/030/049); these are the owner's pre-launch steps. The public receipt-check page still has no rate limit (R-EDU-051; brute-forcing a 10-character code is not practical). Content-filter evasions noted in D-EDU-145 (spaced-out two-word splits, star-masking, cross-alphabet look-alikes) remain by design. The live-class camera light and screen-share-on-reconnect faults (R-EDU-072) are unchanged: fixing WebRTC behaviour blind, days before launch, is riskier than leaving it, so it stays for the owner.

## 2026-12-27 · C-EDU-111 (CSP)
- R-EDU-073 (amendment) The baseline headers now include an enforced safe CSP core (base-uri, object-src, frame-ancestors, form-action) and the full policy in report-only with reporting at /api/csp-report. Still open: move the full policy to enforced once the reports are clean, and then add script nonces + 'strict-dynamic' so script-src can drop 'unsafe-inline'. Until enforced, script-src gives no XSS protection (report-only only warns); the app's output escaping is the live defence, as before.

## 2026-12-29 · C-EDU-112 (coding practice)
- R-EDU-074 · Code runs in the student's browser, so a student who knows how can send made-up results and collect points. Accepted: points are only for practice and never reach marks; every try and its code is kept, so a teacher can be shown it. Open.
- R-EDU-075 · Python is about 6 MB on the first run and takes a while on a slow connection (measured in Innovation Club: 13.7 s at 5 Mbit/s, 59.9 s at 1 Mbit/s). It is kept on the device after that, broken downloads carry on where they stopped, and JavaScript challenges need no download. Open.

## 2026-12-29 · C-EDU-115 (questions and feedback)
- R-EDU-076 · A student may expect a quick answer to something urgent. Mitigated: the content filter opens a safeguarding case for worrying messages, and the page points to "Report a concern". A teacher who is away doesn't pass the question on by itself; an admin sees it waiting under Whole school. Open.

## 2026-12-29 · C-EDU-130 (Office files)
- R-EDU-090 · Opening a file drops what EDUCOM's editor can't hold: pictures, charts, colours, fonts, other sheets, animations. Mitigated: the page lists what was left out, and the person's own file is untouched. Someone who saves over their original with the EDUCOM copy would lose those parts. Open.
- R-EDU-091 · The files have not been opened in Microsoft Office itself, only checked against the published format, and opened with LibreOffice and three Python libraries. Open until someone opens one of each in Word, Excel and PowerPoint.

## 2026-12-29 · C-EDU-131 (linked accounts)
- R-EDU-092 · Someone could save school records to a personal Drive or a public repository. Mitigated: the school can switch each service off, the page warns about both, every save out is logged. They could already download the same file, so this adds a route and not a new permission. Open.
- R-EDU-093 · Tested only against a local stand-in for Google and GitHub written from their documentation. The real sign-in, Google's file list and real saves can't be tested until the owner makes the keys. Open.
- R-EDU-094 · Noticed, not part of this change: when an account must first set up two-step sign-in or a new password, the page it asked for is still sent inside the redirect answer (seen with a System Master account on a local copy: status 307 with the page's words in the body). A browser doesn't show it, but a program with that account's password could read it. Check whether the layout's rule should move to where the page is allowed. Open.
## 2026-12-29 · C-EDU-120 (grade scales by class)
- R-EDU-080 · Changing a class's scale after report cards are out changes the letters on them. Said on the page; the marks stay, the change is in the audit log with the old and new bands, and taking the scale away brings the old letters back. Open.
- R-EDU-081 · (found, not changed) The order of subjects on a report card follows the order rows sit in the database, so it can move after a mark is corrected or a grade is worked out again. The figures are right. Fixing the order would change how every existing report card reads, so it waits for the owner. Open.

## 2026-12-29 · C-EDU-121 (marks from Excel)
- R-EDU-082 · A mark typed against the wrong learner in Excel, with the right number and name, can't be caught. The page shows every mark before saving and approval is unchanged. Open, accepted.

## 2026-12-29 · C-EDU-122 (weighted tests)
- R-EDU-083 · A learner who misses the hard test is judged on the others. That is the usual school practice, but some schools give a nought: they type 0. Said on the page. Open, accepted.
- R-EDU-084 · (found, not changed) A learner who changes class in mid-term keeps the old class on marks already entered, so publishing the new class's sheet doesn't publish theirs. This was so before the tests. Open, for the owner.

## 2026-12-29 · C-EDU-123 (shared screens)
- R-EDU-085 · Anyone who sees the code can show the board on their own phone until the last day. It holds nothing private, the number of browsers is capped, each opening is logged, and a new code ends it. Open, accepted.
- R-EDU-086 · What staff write in an announcement or event for students is shown as written, names included. Said in the help. Open, accepted.

## 2026-12-29 · C-EDU-124 (video library)
- R-EDU-087 · A video on YouTube or Vimeo can be removed or changed by whoever owns it. EDUCOM's own uploads avoid this. Open, for the owner when filling the library.

## 2026-12-29 · C-EDU-125 (lesson recording, off)
- R-EDU-088 · A learner's voice can still reach the teacher's microphone through a loudspeaker. The teacher is told to use headphones. Before switching on: tell parents this in the notice.
- R-EDU-089 · A teacher can show marks or names on a shared screen while recording. The teacher is told not to; the host can delete a recording at once.
- R-EDU-090 · If a whole school is ever deleted from the database, its recordings' files would stay in storage. Delete the school's recordings first. Only matters once recording is on.

## 2026-12-29 · Found while testing C-EDU-120 to C-EDU-125, older than them
- R-EDU-095 · With the offline helper (service worker) running, opening pages very fast can leave the next page waiting for connections. Seen on the local copy over plain HTTP, in the old version too. The live site uses a newer kind of connection, so it may not happen there. Open: check on a real phone.

## 2026-12-29 · C-EDU-117 (topic progress)
- R-EDU-077 · Removing a topic from the syllabus also removes the lessons recorded under it, as already happens with its scores. Open, accepted; the page to remove a topic is for admins and heads of department only.

## 2026-12-29 · C-EDU-118 (subject practice)
- R-EDU-078 · Until teachers add questions, students find an empty page. It says so and tells teachers where to add them. A subject needs three multiple-choice questions for the class level. Open, for schools.

## 2026-12-29 · C-EDU-133 (consent forms)
- R-EDU-096 · The questions, the summary and what a no means were written without a lawyer. To check against the Data Protection and Privacy Act 2019 and its 2021 Regulations: storage in the United States (section 19), health as special personal data, whether chat and live classes need their own consent, and the sentence that some records are needed by law. Open, for the owner's lawyer. Changing the words means a new `NOTICE_VERSION`.
- R-EDU-097 · Existing schools have answers to collect: every consent recorded before this shows as not yet confirmed. Open, for schools. The Consents page lists them.
- R-EDU-098 · Two parents who disagree: the latest answer stands and the earlier one stays in the history. Open, for the lawyer and the owner.
