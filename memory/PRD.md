# LabAuth MVP — Product Requirements Doc

## Original Problem Statement
Build the LabAuth MVP — a deterministic compliance checking system for federally-funded laboratory equipment purchases. Users upload a procurement package PDF; the system extracts structured fields and runs all applicable 2 CFR 200 and NIH GPS compliance rules. No LLMs, no cloud APIs — fully unit-tested.

User explicitly chose:
- Tech stack: PDF spec (Node/Express + React/Vite + PostgreSQL + Prisma)
- Field extraction: strict regex only (no LLM fallback)
- Auth: seeded pilot users **plus** a public registration/login flow

## Architecture
| Layer | Choice |
| :--- | :--- |
| Frontend | React 18 + TypeScript + Vite + Tailwind (port 3000) |
| Backend | Node 20 + Express + TypeScript (tsx watch, port 8001) |
| PDF Extraction | `pdf-parse` + deterministic regex |
| Database | PostgreSQL 15 (local apt install) + Prisma ORM |
| Auth | JWT (bcryptjs) — pilot seed + public /register |
| Hosting | Render / Railway / Emergent native deploy (with managed Postgres) |

Supervisor manages backend + frontend + mongodb (mongodb is unused but kept per platform protected vars).

## User Personas
- **Requestor** (`REQUESTOR`): Lab member submitting equipment purchase requests; uploads procurement packages.
- **Approver** (`APPROVER`): Reviews submitted packages and their compliance results. (Approver dashboard is Phase 3.)
- **Compliance Officer** (`COMPLIANCE_OFFICER`): Reviews ITAR/EAR flagged submissions. (Phase 3.)

## Core Requirements (static)
- Upload a procurement package PDF (max 25 MB)
- Deterministic extraction of: vendor, item, total amount, grant #, PI, grant end date, institution, department, vendor count, document types, delivery estimate
- Self-attestation: ITAR/EAR flag + in-original-budget flag
- 7 compliance rules per 2 CFR 200 + NIH GPS — see README
- Overall status resolution: `CLEAR` / `WARN` / `BLOCKED` / `COMPLIANCE_REVIEW`
- Per-user ACL (Requestors see only their own submissions; Approvers see all)

## What's Been Implemented — 2026-05-15
- ✅ Phase 1: PDF ingestion + regex field extraction (11 unit tests pass)
- ✅ Phase 2: 7-rule compliance engine (20 unit tests pass)
- ✅ JWT auth: `/api/auth/login`, `/api/auth/seed`, `/api/auth/register` (with duplicate + short-password + bad-email validation)
- ✅ Submission flow: POST upload → extract → run rules → persist → return result
- ✅ List + detail endpoints with role-based ACL
- ✅ Frontend pages: LoginPage, RegisterPage, SubmitPage (drag-and-drop + attestation), ResultsPage (status badge, flags with citations, extracted-field rows, completeness bar, document-type chips)
- ✅ AuthProvider context (single source of truth) — fixes earlier sign-out infinite-render bug
- ✅ Friendly 422 error on pdf-parse failures (was 500)
- ✅ data-testid on every interactive element + data-status on the status badge
- ✅ Postgres 15 installed + Prisma schema pushed
- ✅ Three pre-validated test fixtures in `/app/test_fixtures/`
- ✅ End-to-end testing: 17/17 backend pytest + 4/4 frontend E2E scenarios (iteration_2.json — all green)

## Prioritized Backlog
### P1 — Phase 3 (planned end of month per PDF)
- Approver dashboard (list view of all submissions across requestors)
- Approver detail view + Approve / Reject / Request Revision actions
- `audit_log` table + role-based decision workflow
- Email notifications on status change
- Migrate file storage from local disk to S3 (Render disk is ephemeral)

### P2
- AI-assisted narrative assessment (Phase 4 — deferred)
- Submission history page for requestors (`GET /api/submissions` list view in UI)
- Better date parsing for non-US formats (currently US-centric)
- CSV/PDF export of compliance report
- OCR fallback for scanned PDFs

### P3
- Multi-tenancy (per-institution data isolation)
- Webhook integrations for ERP systems
- Slack/Teams notifications
- Configurable thresholds per institution

## Files of Note
- `/app/backend/src/services/complianceEngine.ts` — 7 rules + status resolver
- `/app/backend/src/services/fieldExtractor.ts` — regex patterns + helpers
- `/app/backend/prisma/schema.prisma` — User + Submission models
- `/app/frontend/src/hooks/useAuth.tsx` — AuthProvider (Context)
- `/app/frontend/src/pages/ResultsPage.tsx` — compliance result UI
- `/app/test_fixtures/*.pdf` — 3 pre-validated procurement packages
- `/app/memory/test_credentials.md` — pilot creds + endpoint reference

## Next Action Items
- Phase 3 implementation (approver dashboard + audit log + decisions)
- S3 file storage migration
