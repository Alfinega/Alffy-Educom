# Snapshots

## 2026-12-18 · before C-EDU-001
- Branch `alffy` at a02b852 ("Live lessons: full screen for everyone, and a text tool on the whiteboard (#57)"). Work branch `login-split-screen`.

## S-EDU-LOGIN-001 · 2026-12-18 · Before merging login-split-screen into alffy (going live)
- Production before merge: deployment dpl_4G4gzWC4GzSy2M5HNk9gEE2nTCYe, commit a02b852 on alffy (#57).
- Revert path: roll back to that deployment in Vercel (instant), or revert the squash commit of PR #58 on alffy.
- Approval: his message 2026-12-18 06:41 UTC "Push directly, we shall revert it things don't work out".

## S-EDU-CAMPUS-001 · 2026-12-19 · Before C-EDU-002
- `alffy` at d22de85 (production deployment dpl_2Fz4LDLmjXjxpmHmxtDFiUpvwSjS per the design brain, 18 Dec). Work branch `educom/multi-campus`. Live schema at migration 0015.

## 2026-12-21 · Backups held after the clean-up
- Neon: branch `main` only, plus snapshot snap-still-dew-bblskvfs (main before migration 0024, 21 Dec 07:46 UTC). Old backup branches deleted at the owner's request (V-EDU-061).

## S-EDU-CURR-001 · 2026-12-21 · Before C-EDU-018
- `alffy` at b65941b (#78). Work branch `claude/project-thread-gk5ax0`. Live schema at migration 0024 (25 drizzle rows). Live backup available: snapshot snap-still-dew-bblskvfs; a new snapshot is to be taken right before 0025.

## S-EDU-CURR-002 · 2026-12-21 08:20 UTC · Live backup before migration 0025
- Neon backup branch br-autumn-lab-bbechm08 (`backup-before-0025-curriculum-2026-12-21`) from main at LSN 0/34B5C78. Snapshot snap-still-dew-bblskvfs (before 0024) also kept. The project allows one snapshot, so further backups are branches.

## S-EDU-CURR-003 · 2026-12-21 · Before C-EDU-021
- `alffy` at 9ef67ff (#82). Work branch `claude/project-thread-gk5ax0`. Live schema at migration 0025 (26 drizzle rows). A backup branch is to be made right before 0026 is applied.

## S-EDU-CURR-004 · 2026-12-21 08:53 UTC · Live backup before migration 0026
- Neon backup branch br-lively-snow-bb424ds6 (`backup-before-0026-topics-2026-12-21`) from main at LSN 0/34D15C8, no compute. Earlier backups kept: br-autumn-lab-bbechm08 (before 0025) and snapshot snap-still-dew-bblskvfs (before 0024).

## S-EDU-PWD-001 · 2026-12-21 09:08 UTC · Live backup before the password reset
- Neon backup branch br-old-meadow-bbvev2ba (`backup-before-password-reset-2026-12-21`) from main at LSN 0/350C950, no compute. Holds every account's previous password hash. Earlier backups kept.

## S-EDU-CURR-005 · 2026-12-21 09:20 UTC · Live backup before migration 0027
- Neon backup branch br-frosty-tooth-bbylcj1k (`backup-before-0027-gradebook-2026-12-21`) from main at LSN 0/3512CD0, no compute. Earlier backups kept (br-old-meadow-bbvev2ba, br-lively-snow-bb424ds6, br-autumn-lab-bbechm08, snapshot snap-still-dew-bblskvfs).

## S-EDU-CURR-006 · 2026-12-21 · Before C-EDU-024
- `alffy` at c57e554 (#88). Work branch `claude/lsc-report-card`. Live schema at migration 0027 (28 drizzle rows). A backup branch is to be made right before 0028 is applied.

## S-EDU-CURR-007 · 2026-12-21 09:54 UTC · Live backup before migration 0028
- Neon backup branch br-little-star-bbj3py46 (`backup-before-0028-uneb-results-2026-12-21`) from main at LSN 0/3577748, no compute. Earlier backups kept (br-frosty-tooth-bbylcj1k, br-old-meadow-bbvev2ba, br-lively-snow-bb424ds6, br-autumn-lab-bbechm08, snapshot snap-still-dew-bblskvfs).

## S-EDU-CURR-008 · 2026-12-21 · Before C-EDU-025
- `alffy` at the go-live record of C-EDU-024 (#90). Work branch `claude/uneb-pack`. Live schema at migration 0028 (29 drizzle rows). A backup branch is to be made right before 0029 is applied.

## S-EDU-CURR-009 · 2026-12-21 10:10 UTC · Live backup before migration 0029
- Neon backup branch br-gentle-moon-bbvt5kw4 (`backup-before-0029-uneb-submissions-2026-12-21`) from main at LSN 0/3595A48, no compute. Earlier backups kept (br-little-star-bbj3py46, br-frosty-tooth-bbylcj1k, br-old-meadow-bbvev2ba, br-lively-snow-bb424ds6, br-autumn-lab-bbechm08, snapshot snap-still-dew-bblskvfs). Seven backups now exist; the owner may want to prune old ones (ask first).

## S-EDU-USERS-001 · 2026-12-21 · Before C-EDU-027
- `alffy` at 0373778 (#95). Work branch `claude/add-user`. No schema change in this work, so no backup branch or snapshot was made.

## S-EDU-PWD-002 · 2026-12-22 08:09 UTC · Live backup before the second password reset and two-step reset
- Neon backup branch br-square-bird-bbq15ijn (`backup-before-password-mfa-reset-2026-12-22`) from main at LSN 0/38F5C60, no compute. Holds the previous password hashes and the one two-step (TOTP) record.

## S-EDU-CLASS-001 · 2026-12-25 · Before C-EDU-109
- `alffy` at 1f797ca (#173), deployment dpl_EoWC9Lo3XHazSZYmkHKbjqPNm8N6. No schema change, so no backup branch was made.

## S-EDU-PORTAL-001 · 2026-12-29 05:54 UTC · Live backup before migrations 0072 to 0075
- Neon backup branch br-ancient-bird-bbb7vh5z (`backup-before-0072-portal-features-2026-12-29`) from main at LSN 0/69F3D50, no compute. `alffy` was at efa95d2 (#180), deployment dpl_27ujX3ymYZUjWw5pX6uvMLfkSxDa.

## S-EDU-LINKS-001 · 2026-12-29 09:29 UTC · Live backup before migration 0076
- Neon backup branch br-billowing-feather-bbpv5s85 (`backup-before-0076-office-links-2026-12-29`) from main at LSN 0/6D60688, no compute, ready. `alffy` was at 0d06794 (#185), deployment dpl_AchYG1vjk1inb3vHhRG7hcKYAvFR.

## S-EDU-SIX-001 · 2026-12-29 10:17 UTC · Before migrations 0077 to 0080
- No new backup branch could be made: the Neon project is at its limit of 10 branches, and its one snapshot place is taken. No old backup was deleted; clearing any is the owner's to approve.
- Used instead: br-billowing-feather-bbpv5s85 (made 09:29:42 UTC the same day, S-EDU-LINKS-001). Checked before migrating: no row in any table with a created or updated time had changed since it was made, so it held the same data. It is at migration 0075. Also Neon's own 6-hour history, LSN 0/6E6F800 at 10:17:15 UTC.
- `alffy` was at 192e997 (#188), deployment dpl_HEhcbwsDmWffiKhaMgSS7nQwYbRp. That deployment is the version to go back to; the new tables can stay, since the older code does not use them.

<<<<<<< Updated upstream
## S-EDU-TOPICS-001 · 2026-12-29 10:54 UTC · Live backup before migrations 0081 and 0082
- Neon backup branch br-holy-water-bbachryb (`backup-before-0081-topic-lessons-2026-12-29`) from main at LSN 0/6F44F38, no compute, ready. `alffy` was at eb13157 (#196), deployment dpl_BFbf8eaUU1B5gLJ24X6HjPMBQLXo. That deployment is the version to go back to; the new table and column can stay, since the older code does not use them.

## S-EDU-PRUNE-001 · 2026-12-29 · Amendment: the six backups of 21 December are deleted
- On the owner's yes (about 10:39 UTC), these Neon backup branches were deleted: br-autumn-lab-bbechm08, br-lively-snow-bb424ds6, br-old-meadow-bbvev2ba, br-frosty-tooth-bbylcj1k, br-little-star-bbj3py46, br-gentle-moon-bbvt5kw4. Entries above that name them stay as history; those copies no longer exist.
- Read back from Neon at about 11:04 UTC, still there: br-square-bird-bbq15ijn (22 December), br-ancient-bird-bbb7vh5z, br-billowing-feather-bbpv5s85 and br-holy-water-bbachryb (all 29 December), beside main.
=======
## S-EDU-CONSENT-001 · 2026-12-29 11:08 UTC · Live backup before migration 0083
- Neon backup branch br-royal-night-bb2doikh (`backup-before-0083-consent-records-2026-12-29`) from main at LSN 0/6F64C18, no compute, ready. The database was at migration 0082 with 202 tables. `alffy` was at 3069ef4 (#195), deployment dpl_6KDZMULNtXpnSHU7PhU5RFvFJWf8.
>>>>>>> Stashed changes
