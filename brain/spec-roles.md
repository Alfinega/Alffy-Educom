---
tags: [brain, spec, roles, auth]
---

# Spec §3 — Roles, RBAC/ABAC, Permission Matrix

Source: spec §3. Every access decision (including reads on sensitive data) is evaluated through **RBAC + ABAC simultaneously**.
Part of [[index|🧠 Brain]] · See also [[spec-security]], [[spec-features]]

## Role hierarchy (8 levels, 2 tiers)

| Level | Role | Scope | Key authority |
|---|---|---|---|
| 1 | System Master | Platform-wide (Alfinega) | Full control, kill switches, legal overrides, pricing, global config |
| 2 | System Admin | Platform-wide (operational) | Institution mgmt, user oversight, audit access, feature flags |
| 3 | System Operator | System-wide, function-scoped | DB Admins, Data Entrants, Cyber Security Officers, Support Engineers |
| 4 | Institution Admin | Institution | Staff mgmt, curriculum, 16-category settings, finance, provisioning, branding |
| 5 | HOD | Department | Teacher mgmt, subject policy, curriculum, exam approval, resources (Finance/Technical/Science/Arts/subject HODs) |
| 6 | Staff | Class/subject | Delivery, grading, attendance, communication, resources |
| 7 | Student | Assigned classes | Learning, submissions, marketplace purchases, collaboration |
| 8 | Parent/Guardian | **Relational (lateral, non-hierarchical)** | Progress, communication, fees, consent — scoped to own child |

## Two-axis RBAC model

- **Vertical:** authority level (Master → Student/Parent). **Horizontal:** scope (System-wide / Institution / Department / Class / Relational).
- Non-teaching staff (librarians, finance, IT, counsellors): Teacher-level base role + **secondary role attributes** via ABAC (e.g. finance officer gets financial module, blocked from academic entry).

## ABAC attributes (evaluated per decision)

Institution isolation · campus · department · class enrolment (teachers see only their students) · academic year · age/minor flag · geofence (attendance) · time window (exams) · consent status · subscription tier.

## Permission matrix (authoritative)

| Operation | Master | SysAdmin | SysOperator | InstAdmin | HOD | Staff | Student | Parent |
|---|---|---|---|---|---|---|---|---|
| Platform Config | ✓ | Read | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Institution Mgmt | ✓ | ✓ | ✗ | Own | ✗ | ✗ | ✗ | ✗ |
| User Create/Delete | ✓ | ✓ | ✗ | Own Inst | Dept | ✗ | ✗ | ✗ |
| Curriculum Setup | ✓ | ✓ | ✗ | ✓ | Dept | Own class | ✗ | ✗ |
| Grade Entry | ✓ | ✓ | ✗ | View | Dept | Own class | ✗ | ✗ |
| Attendance | ✓ | ✓ | ✗ | View | Dept | Own class | Self | ✗ |
| Financial | ✓ | ✓ | ✗ | ✓ | ✗ | View own | View own | View child |
| Audit Logs | ✓ | ✓ | ✓ | Own Inst | ✗ | ✗ | ✗ | ✗ |
| Kill Switch | ✓ | L1–3 | ✗ | L4 | ✗ | ✗ | ✗ | ✗ |
| Marketplace Sell | ✓ | ✓ | ✗ | ✓ | ✓ | ✓ | Peer only | ✗ |

## Role refinements (owner-approved 2026-10-01, amend spec)

- Teaching role is `teacher` (spec: Staff). Operator is function-scoped (`operatorFunctions`: db-admin, data-entrant, security, support).
- Parent impersonation restricted to institution_admin+.
- System Master sessions capped at 4h + login-alert audit (`auth.signin` privileged).
- Planned, not yet built: Auditor (read-only), Support lane, API principal, named Finance Officer; custom role editor needs a Role table (string roles today).

## Roles management tooling (spec §4.7)

Visual role editor, system vs custom roles, per-role Select-All, granular matrix across 7 categories: General & System · Student Information · Academics · HR & Staff · Examinations · Finance · Facilities.
