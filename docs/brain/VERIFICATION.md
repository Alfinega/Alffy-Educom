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
