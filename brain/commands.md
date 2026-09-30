---
tags: [brain, commands]
---

# Commands

Part of [[index|🧠 Brain]] · See also [[tech-stack]], [[conventions]]

- Dev: `npm run dev` → http://localhost:3000
- Build: `npm run build` · Prod serve: `npm run start`
- Lint: `npm run lint` (= bare `eslint`; flat `eslint.config.mjs`)
- Typecheck: `npx tsc --noEmit` (no script defined — don't expect `npm run typecheck`)
- Tests: **none** — no runner, no CI workflows. Verify via `build` + `lint` + `tsc`.

> If scripts change, update this note + [[../AGENTS]] `AGENTS.md` in the same task.
