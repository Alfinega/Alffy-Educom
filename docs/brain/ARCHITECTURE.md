# Architecture

## 2026-12-18 (as read at commit a02b852)
- Monorepo (npm workspaces + Turborepo): `brain/` shared TS package, `web/` Next.js app + API, `mobile/` Expo, `desktop/` Tauri.
- web/src/app route groups: `(site)` public website with its own layout (sticky header, nav, footer, `site.css` palette `--s-*`, Bricolage Grotesque display font); `(app)` signed-in app; `login/` sign-in actions and the two-step code page.
- Sign-in: Better Auth email + password (`login/actions.ts` `login`), optional TOTP step at `/login/mfa`, then `/start`.
- After C-EDU-001: the `/login` page file is `web/src/app/(site)/login/page.tsx` (inherits the site header/footer); its actions stay in `web/src/app/login/actions.ts`; `/login/mfa` unchanged.

## 2026-12-21 · Curriculum (C-EDU-018 to C-EDU-021)
- The curriculum lives on the class level (levels.curriculum). Subjects carry the NCDC fields. Topics (curriculum_topics) belong to a subject, a level and a term; learning_outcomes hang off a topic; student_electives links a learner to their S3–S4 electives.
- Pages under `web/src/app/(app)/curriculum/`: the main page (levels, subjects, centre numbers), `topics/` (syllabus and Excel import), `electives/`. Excel files are read and written on the server only: the import is a server action taking the uploaded file, the template and export are GET `/api/curriculum/sheet`. The sheet rules are pure in `web/src/lib/curriculum-sheet.ts`.

## 2026-12-21 · Add user (C-EDU-027)
- Who may add whom is pure in `web/src/lib/add-user-rules.ts` (addableRoles, staffAddProblem, studentAddProblem, systemAddProblem). The writes are in `web/src/lib/accounts.ts`; the page and its four actions in `web/src/app/(app)/users/new/`. The Settings "Add person" form (settings/actions.ts addMember) checks the same addableRoles.
- Enrolling a student is one shared function, `web/src/lib/enrol.ts` enrolInTx, used by the enrolment wizard (students/actions.ts) and by Add user.
