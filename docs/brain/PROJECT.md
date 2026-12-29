# Project

## 2026-12-18
- EDUCOM: school management for Ugandan schools (web, mobile, desktop). Web is Next.js 16 on Vercel project `alffy-educom`; production branch `alffy` goes live on push; other branches get preview links. Database: Neon Postgres.
- Ask (Mr. Mullo Nashiifu, 2026-12-18): before presenting EDUCOM to Light High School Seguku at 13:00 Kampala time, make the sign-in page more than a bare form: an EDUCOM introduction on the left, sign-in on the right. Follow-up: keep the public website's navbar and footer on the sign-in page so visitors can go back to any page first.

## 2026-12-19 · Build the remaining web features (amendment, append-only)
- Ask (Mr. Mullo Nashiifu, 19 Dec 15:38 UTC): "now build this project, fill in all the remaining features non stop until everything is in place, focus on web first leave all the other platforms". Decisions the same message: multi-campus; Uganda first; add Uganda's Data Protection and Privacy Act 2019; keep end-to-end encrypted chat but allow access "through impersonation" (design first, approval before building); uploads wait.
- 19 Dec 15:40 UTC he chose to work on branches and approve each push live (replaces "always put everything live" for this task). 15:44 UTC: school subscription plans = the five priced tiers (Trial, Basic, Standard, Premium, Enterprise).
- Order: multi-campus, school onboarding, school billing, then scheduler, outage extra time, ID encryption, payments and SMS behind configuration, the rest. Mobile, iOS and desktop untouched.

## 2026-12-21 · Curriculum work (amendment, append-only)
- Ask (Mr. Mullo Nashiifu, 21 Dec 08:00 UTC): pick up EDUCOM for full go-live on 1 January 2027; next big piece is Uganda's lower secondary competency-based curriculum (research and an 18-item gap list in the Claude doc "Uganda's competency-based curriculum and what EDUCOM needs"). Report first, then work in order. He chose (08:03 UTC) to start step 1: curriculum per class level, the NCDC subject catalogue, and LIN, UNEB index and centre numbers.
- Plan agreed: 1 foundation, 2 topics and competencies plus elective registration, 3 gradebook (AOIs on the 1 to 3 scale, projects, no ranking), 4 new report card and reworked transcripts, 5 UNEB continuous-assessment pack. Each step on its own branch; the owner says yes before each goes live.

## 2026-12-21 · Status amendment
- The Lower Secondary Curriculum work (gap list items 1 to 18, except UNEB's own file format and promotion by school policy) is live: curriculum per level and identifiers (C-EDU-018), topics and electives (C-EDU-021), competency gradebook and projects (C-EDU-023), LSC report card, transcripts and UNEB results (C-EDU-024), UNEB pack (C-EDU-025). Still open: UNEB's capture template (R-EDU-037), LSC promotion policy (R-EDU-032), checks with a real school (R-EDU-027, R-EDU-031, R-EDU-035).

## 2026-12-21 · Add user (amendment, append-only)
- Ask (Mr. Mullo Nashiifu, 21 Dec 11:00 UTC): "i need from system masters to hods to have a feature of adding a user(account) to the system". 11:02 UTC: "system admin to hod can add both staff and students". Standing rule for EDUCOM: put work live on the default branch, revert if it goes wrong.
- Built as C-EDU-027: page `/users/new` ("Add user"). Level rule (D-EDU-065) is the default chosen for him; he can change it.

## 2026-12-29 · Six additions picked from another school portal (amendment, append-only)
- Ask (Mr. Mullo Nashiifu, 29 Dec 08:18 UTC): "In educom, 1, 2, 3 and 4", answering a list of four picks (grade scales by level, marks from Excel, more than one weighted test a term, a shared class login that is view only and expires), and "lets add the recorded lessons festure but keep it deactivated", "video library, lets just pick a leaf, we are gonna build our own", "actually the shared login can help on live dashboards like voting".
- Ideas only were taken from the other portal: no code, wording, design or video of theirs is used.
- IDs C-EDU-120 to 125, D-EDU-160 on, R-EDU-080 on and V-EDU-210 on belong to this work; the gap before them is deliberate, because other work was numbering at the same time.
