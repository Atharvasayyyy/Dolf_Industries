# Dolphine full-system verification report

Date: 2026-11-30  
Scope: Phase 1–3 implementation at commit `8a313a3`, plus the read-only Phase A audit artifacts in this directory.

## Executive verdict

**NOT READY FOR PRODUCTION / NOT VERIFIED.** The repository builds and the live Supabase/Postgres smoke test now authenticates a Super Admin and returns 200 for the core API groups, but the requested acceptance bar is not met. The audit found incomplete end-to-end integration across Phase 2/3 workflows, an attachment storage contract that returns a path rather than a usable signed URL, incomplete exports and dashboards, and missing browser/accessibility/concurrency evidence. The production-stage serialization defect found in the live run was fixed in `AUDIT-010` and reverified with a 200 response.

## Findings

| ID | Severity | Finding | Evidence | Acceptance impact |
|---|---|---|---|---|
| AUD-001 | High | `/auth/me` has authentication but no permission guard. | `backend/tests/audit/test_route_protection.py` fails with `/auth/me`; route inventory in `ROUTES.md`. | Violates the strict every-non-health-route authorization requirement. |
| AUD-002 | High | Attachment request/download returns `storage_path` as `signed_url`; the frontend then performs `PUT` to that path. | `backend/app/api/v1/phase2.py:88,100`; `frontend/src/components/attachment-panel.tsx:12`. | Private Supabase Storage upload/download flow is not functional or verifiable. |
| AUD-003 | High | Export coverage is incomplete and no export UI is wired. | Only `/exports/jobs`, `/exports/invoices`, `/exports/stock-transactions` exist; no stock-balance, audit-log, or purchase-order export and no export component. | Phase 3 export acceptance is not met. |
| AUD-004 | High | Management/production dashboards and Phase 2 detail workflows are not integrated into dedicated screens. | `router.tsx` routes only the admin overview; Phase 2/Accounts use `future-page.tsx`; job detail tabs are disabled/unwired. | The system is not fully integrated end-to-end by subsystem. |
| AUD-005 | Medium | Alembic drift checking now reaches model comparison but reports model/schema drift (missing model indexes/unique constraints and a missing attachment job FK). | `alembic check` reports `remove_constraint`, `remove_index`, and `add_fk` operations. | Schema drift remains unresolved and must be reconciled before CI can be green. |
| AUD-006 | Medium | Notification bell/dropdown and command palette are absent. | No matching frontend components; backend `/notifications` exists only as an API route. | UX acceptance items are missing. |
| AUD-007 | High | Required Playwright E2E, axe accessibility, concurrency, and clean Docker acceptance evidence is absent. | No browser/concurrency suites in repository; Docker daemon unavailable in audit environment. | The requested verification level cannot be claimed. |
| AUD-008 | Medium | Production dependency audit reports one high and two moderate advisories. | `npm audit --audit-level=high --omit=dev`: zod high; react-router moderate (upgrade paths are breaking). | Dependency hardening remains open. |
| AUD-010 | High → Fixed | `/production/stages` attempted to serialize a SQLAlchemy ORM object inside a mapping. | Live request previously returned 500; `194a45c` changes the endpoint to return `StageTemplateOut` models; live request now returns 200 with 8 templates. | Closed for this endpoint; broader Phase 2 integration remains open. |

## Acceptance checklist

| Area | Result | Evidence |
|---|---|---|
| A1 schema/migrations/constraints | PARTIAL | Clean upgrade/downgrade/upgrade succeeded; RLS and indexes inspected; `alembic check` failed (AUD-005). |
| A2 backend auth/RBAC/API | PARTIAL | Ruff, mypy and 11 pytest tests pass; route audit fails for `/auth/me`; storage contract fails review. |
| A3 frontend UX/integration | FAIL | ESLint, TypeScript, Vitest and production build pass, but integration matrix records missing forms, tabs, dashboards, exports and notifications. |
| A4 file storage/attachments | FAIL | Attachment endpoints persist metadata but do not produce a signed Storage URL. |
| A5 tests/quality gates | FAIL | Unit checks pass; required Playwright/axe/concurrency suites are absent. |
| A6 deployment/security | PARTIAL | Secrets are not committed and private-RLS tables are present; Docker acceptance was not runnable and npm advisories remain. |

## Test inventory and baseline

- Backend: `ruff check .` PASS; `mypy --config-file pyproject.toml app scripts` PASS; `pytest -q` PASS (11 tests).
- Frontend: `npm run lint` PASS; `npm run typecheck` PASS; `npm test -- --run` PASS (1 test); `npm run build` PASS.
- Database: disposable PostgreSQL database successfully upgraded, downgraded to base, and upgraded again.
- Security/schema inspection: all business tables have row-level security enabled; expected indexes and unique constraints are present in the database.
- Audit-only regression: `pytest tests/audit/test_route_protection.py -q` FAIL (AUD-001).

## Phase B handoff

Phase A is complete. Phase B has started in separate audit commits: `AUDIT-001-005` adds the missing `/auth/me` permission dependency and registers all model metadata with Alembic. The route-protection regression now passes; `alembic check` correctly reaches comparison but still reports unresolved schema/model drift. AUD-002, AUD-003, AUD-004 and AUD-007 remain open, so the product must not be described as verified.

## Live connected-environment smoke test

On 2026-12-01, the configured Supabase project accepted a temporary Super Admin test account and the account was used to obtain a real access token. Authenticated GET smoke tests returned 200 for users, roles, permissions, customers, jobs, invoices, suppliers, materials, purchase orders, stores, production jobs, accounts, dashboards, notifications, and the three implemented export endpoints. Frontend lint, typecheck, Vitest, and production build also passed. This is smoke evidence only; it does not replace the required scenario, concurrency, accessibility, or full E2E suites.

See [ROUTES.md](ROUTES.md), [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md), [RUNBOOK.md](RUNBOOK.md), and [BACKLOG.md](BACKLOG.md) for the route-level evidence, workflow mapping, repeatable commands, and prioritized remediation list.
