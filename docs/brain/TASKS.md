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
