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
