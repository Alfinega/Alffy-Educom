# Changes

## C-EDU-001 · 2026-12-18 · Split-screen sign-in page with the site's navbar and footer
- Files: `web/src/app/login/page.tsx` moved to `web/src/app/(site)/login/page.tsx` and rewritten; `docs/brain/*` created.
- What: left panel (headline, four highlights, illustrative fee and SMS cards, who signs in, platforms, link to features); right panel (sign-in form unchanged in fields, names, autocomplete and action; session-ended notice; two-step hint; Book a demo box; dev-only demo hint).
- Auth behaviour: unchanged. Same `login` server action, same redirect to `/start` when already signed in, same `?ended=1` notice.
- Decisions: D-EDU-001 to D-EDU-004. Risks: R-EDU-001, R-EDU-002.
- Verification: see V-EDU-001 to V-EDU-004.
