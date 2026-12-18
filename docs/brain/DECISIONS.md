# Decisions

## 2026-12-18
- D-EDU-001 Project brain at `docs/brain/`, not `brain/`, because `brain/` is an existing code workspace named by the owner.
- D-EDU-002 Move only the sign-in page into the `(site)` route group so it gets the public header and footer; keep `actions.ts` and `mfa/` where they are so every existing import and redirect is unchanged.
- D-EDU-003 Left panel copy is taken from claims the public site already makes (home and features pages); nothing new is claimed. The fee and SMS cards are labelled illustrative in code and hidden from screen readers.
- D-EDU-004 On phones the form comes first and the introduction follows, so signing in is never pushed below the fold.
