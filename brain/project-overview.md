---
tags: [brain, overview]
---

# Project Overview

Part of [[index|🧠 Brain]] · See also [[architecture]], [[tech-stack]], [[commands]]

- **Name:** `alffy-educom` (`0.1.0`, `private: true`)
- **What:** **Alffy Educom** — an online international education management system (planned; code is still the scaffold, no product features built yet).
- **Ownership:** owned, run, maintained and powered by **Alffy Alfinega**.
- **Deploys to:** Vercel (per stock README; no `vercel.json`, no CI workflows in repo)
- **State (2026-10-01):** boilerplate home page only (`src/app/page.tsx` — Next logo, "edit page.tsx" hero, Deploy/Docs links). No `pages/`, no `src/components/`, no API routes, no env files.

## Product scope (to be defined)

- "Online international education management system" implies: courses/programs, students, enrolment, payments (multi-currency?), scheduling across timezones, i18n — but **none of this is specced yet**. Don't scaffold domains until the owner confirms scope.
- Open decisions: first milestone, required backend/DB/auth, target locales, Babylon.js 3D role (campus tour? interactive learning?).
- **2026-10-01: master spec received** (`EDUCOM_Master_Specification_V5-0-1.docx`, V5.0, CONFIDENTIAL). Extracted to `brain/spec-*.md` (all sections **except §2 Technology Stack**, deferred to design per owner). Scope is now defined — see [[spec-vision]], [[spec-features]], [[spec-roadmap]].

## Boundaries

- Frontend only. No backend / DB / auth / API routes exist yet.
- Static assets live in `public/` (`next.svg`, `vercel.svg`, etc.).
