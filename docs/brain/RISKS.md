# Risks

## 2026-12-18
- R-EDU-001 The sign-in page now renders inside the public site layout, which calls `getCtx()` once more per request (layout + page). Small extra cost; same call the site pages already make.
- R-EDU-002 The site header shows "Sign in" and "Book a demo" on the sign-in page itself; harmless but slightly redundant.
- R-EDU-003 (carried from the design brain) The repository is public.
