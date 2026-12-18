# Architecture

## 2026-12-18 (as read at commit a02b852)
- Monorepo (npm workspaces + Turborepo): `brain/` shared TS package, `web/` Next.js app + API, `mobile/` Expo, `desktop/` Tauri.
- web/src/app route groups: `(site)` public website with its own layout (sticky header, nav, footer, `site.css` palette `--s-*`, Bricolage Grotesque display font); `(app)` signed-in app; `login/` sign-in actions and the two-step code page.
- Sign-in: Better Auth email + password (`login/actions.ts` `login`), optional TOTP step at `/login/mfa`, then `/start`.
- After C-EDU-001: the `/login` page file is `web/src/app/(site)/login/page.tsx` (inherits the site header/footer); its actions stay in `web/src/app/login/actions.ts`; `/login/mfa` unchanged.
