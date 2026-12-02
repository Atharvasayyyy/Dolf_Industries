# RBAC verification report

**Final verdict: READY WITH FIXES (RBAC scope), 2 December 2026.**

All 4 Critical and 5 High findings are fixed. The 2 Medium findings are resolved; the mandatory catalogue's unused action codes are explicitly documented. A clean disposable Supabase reset, migrations through 0012, real Super Admin bootstrap, private Storage, and the complete runbook passed: **81 backend tests, 64 frontend tests, 10 real-browser tests; no skips**. All R4.1-R4.9 scenarios passed. Backend/frontend lint and type checks, production build, credential scan and browser error checks passed.

Executed command and output: [RBAC_FINAL_CHECKS.txt](RBAC_FINAL_CHECKS.txt). The API inventory has 91 operations including public health; all 90 authenticated operations have positive real-data coverage. Higher-action routes also reject matching-view-only callers. Fixes were committed separately after the Phase A report in commit 5dade7f.

Verification used an isolated local Supabase database. Deployment requires applying migrations 0007-0012 to the application's Supabase database; atomic staff provisioning requires Auth and application tables in that same database.

## Phase A verdict: NOT READY

Initial findings: **4 Critical, 4 High, 2 Medium**. No application files were changed during Phase A; only audit tests and `docs/AUDIT/` were added. Existing UI work predates this audit and is not part of these findings.

Baseline: frontend **55 passed**; backend **32 passed, 1 skipped** on disposable migrated Postgres. The completed Phase A security reproductions produced **13 failed / 5 passed**, including the invoice-export leak. Missing management controls are reproduced by two RTL tests. See `RBAC_RUNBOOK.md`, raw output in `RBAC_PHASE_A_TESTS.txt` and `RBAC_PHASE_A_UI.txt`, and live catalogs in `evidence/schema-before.json`. The Phase A inventory at commit 5dade7f had **85 OpenAPI operations**; the current `RBAC_ROUTES.md` reflects 91 after the corrections.

## Seven requirements

| # | Requirement | Phase A result | Evidence | Resolution |
|---|---|---|---|---|
| 1 | Super Admin creates custom roles | FAIL | Roles screen has no create control; `rbac-ui.test.tsx` first test | PASS after fixes; see final evidence below |
| 2 | Per-module/action permission matrix | FAIL | Roles screen only lists roles; no editor; live catalogue has 84 codes | PASS after fixes; see final evidence below |
| 3 | Immediate role changes without re-login | PARTIAL | `test_permissions_and_role_changes_take_effect_on_next_request` passes; no frontend 403 invalidation | PASS after fixes; see final evidence below |
| 4 | Staff creation/password/role/reset/activation | FAIL | Users screen only lists; `rbac-ui.test.tsx` second test; backend methods exist but delegation is unsafe | PASS after fixes; see final evidence below |
| 5 | Locked unique system role and last admin | FAIL | Raw SQL rename, unset-system, revoke/move grants and deactivate last admin succeed | PASS after fixes; see final evidence below |
| 6 | API + RLS + frontend enforcement | FAIL | Delegated grants/assignments succeed; forged SQL app identity passes has_permission; jobs export leaks invoice totals | PASS after fixes; see final evidence below |
| 7 | Audit actor and before/after for every RBAC action | PARTIAL | Live audit triggers exist, but password-reset event has no before/after; audit UI does not expose diffs; denied escalation not logged | PASS after fixes; see final evidence below |

## Historical Phase A R1-R4 evidence

| Area | Check | Result | Evidence |
|---|---|---|---|
| R1 | Required 13 modules × 6 actions | PASS | `test_catalogue_has_all_required_module_actions`; live snapshot contains 84 entries (includes legacy permissions module) |
| R1 | System role has every catalogue ID | PASS | Same test; live system_role snapshot: grants and catalogue equal |
| R1 | role_permissions composite primary key | FAIL | Live constraints show `PRIMARY KEY (id)` plus UNIQUE(role_id,permission_id) |
| R1 | profiles role FK / non-null | PASS | Live constraint and column schema; NOT NULL role_id with roles FK |
| R1 | Case-insensitive role uniqueness | FAIL | `test_role_names_are_case_insensitive` inserts both spellings |
| R1 | Raw SQL system/last-admin protections | FAIL | Parametrized system-role test and last-active-admin test |
| R1 | SECURITY DEFINER / fixed search_path | PASS | Live pg_proc snapshot, not just migration text |
| R1 | No-subject permission checks | FAIL | `test_anonymous_permission_check_ignores_forged_app_identity`: returns true |
| R1 | RLS and no authenticated table writes | PASS | `test_rbac_tables_are_read_only_for_authenticated_and_own_profile_only`; live policy inventory |
| R1 | Audit append-only / audit triggers | PASS | Existing `test_audit_is_append_only` baseline, live trigger inventory |
| R2 | Mass-assignment rejection | PASS | `test_protected_role_payload_fields_are_rejected`; Pydantic extra=forbid |
| R2 | Same-token revoke/re-add/role switch/deactivation | PASS | `test_permissions_and_role_changes_take_effect_on_next_request` with real SQL/real FastAPI JWT validation |
| R2 | Permission dependency | FAIL | `test_higher_action_implies_view`: jobs.edit stored without jobs.view |
| R2 | Delegation / own-role / Super Admin assignment | FAIL | `test_delegated_manager_cannot_escalate`: grant_unheld, edit_own, assign_system all return 200 |
| R2 | Self deactivation | FAIL | Same parametrization deactivate_self returns 200 |
| R2 | Nested invoice privacy | PARTIAL | Job detail omits invoices without view; jobs CSV serializes invoice totals anyway (`test_jobs_export_does_not_leak_the_invoice_ledger`) |
| R2 | Real Auth create/login/reset/compensation | NOT VERIFIED | Isolated Supabase running on ports 15421/15422; real Auth scenarios not yet executed |
| R2 | Complete endpoint matrix / semantic coverage | PARTIAL | 85-operation dependency inventory generated; 43 catalogue codes have no endpoint dependency; tag DELETE currently requires jobs.edit |
| R3 | Role matrix / staff controls | FAIL | Two Phase A RTL reproductions; source inspection recorded in UI matrix |
| R3 | Focus/interval refresh | PARTIAL | Auth query already has 60-second interval; default query focus behavior exists; 403 refresh is absent |
| R3 | Every button/tab reacts to permissions | FAIL | Quality, Production, Procurement, Customers and job detail expose mutation controls without matching action checks |
| R3 | Service key absent in production bundle | NOT VERIFIED | Must scan the final build without printing key contents |
| R4 | Scenarios 1–9 | NOT RUN | No real-browser scenario has passed yet; do not treat unit/integration tests as E2E evidence |

## Findings and reproductions

| ID | Severity | Finding / reproduction | Root cause / proposed fix | Resolution |
|---|---|---|---|---|
| RBAC-001 | Critical | A role manager PUTs another role with audit.view, edits own role, assigns Super Admin; 200 instead of denial | `services/admin.py` only validates permission IDs, not actor scope. Resolve current actor from DB; forbid own role edits, system targets and unheld grants/assignments | Fixed - e08aa78; delegated escalation tests and R4.7 |
| RBAC-002 | Critical | Raw SQL renames/unlocks system role, deletes/moves its grants, deactivates last admin | No DB invariant triggers. Add immutable system-role/grant checks, one-system-role uniqueness, serialized last-admin trigger | Fixed - c73fc48; raw SQL guards, future grants and R4.8 |
| RBAC-003 | Critical | SET ROLE authenticated, clear JWT subject, set app.current_user_id=admin; has_permission returns true | RLS identity resolver trusts app GUC before JWT subject. Restrict trusted app identity to server connection context | Fixed - 35cc446, a7aa93a; authenticated and custom SQL role forgery regressions |
| RBAC-004 | Critical | jobs.view + jobs.export exports invoiced_total and actual invoice amount without invoices.view | Jobs export reuses Accounts DTO. Redact forbidden nested data consistently from export/dashboard payloads | Fixed - 809f2f3, bf46803; nested redaction, CSV/search and positive route matrix |
| RBAC-005 | High | Case-variant roles coexist; role_permissions PK is id; higher actions lack view | Missing DB constraints and dependency normalization. Add CI uniqueness/composite key and view implication in API/UI/seed | Fixed - 925cbd7; canonical names, composite PK and view dependency tests |
| RBAC-006 | High | Custom-role user deactivates self; delegated reset/create protections incomplete | Staff service lacks caller/target comparison. Add self, scope, Super Admin restrictions; prove real Auth compensation/atomicity | Fixed - 7cdca30; real Auth atomicity, lifecycle and password tests |
| RBAC-007 | High | No create/edit/delete role matrix or create/edit/reset staff UI | List-only pages. Implement required management controls with dynamic catalogue, assignable roles, locked/self guards, confirmations and unsaved-change handling | Fixed - 4eddcb0; matrix RTL and R4.1/R4.7/R4.8 |
| RBAC-008 | High | 403 does not refresh permissions; inactive profile leaves a workspace error; ungated module actions visible | No shared 403 invalidation; incomplete Can/usePermissions coverage. Update session refresh and every action/tab/route affordance | Fixed - 59f2eac, bc955f8; refresh/cached-label RTL and R3/R4 live sessions |
| RBAC-009 | Medium | 43 dead catalogue codes; DELETE tag uses edit; account export UI uses jobs/invoices export instead of accounts.export | Route/permission semantics drift. Correct supported actions; document intentionally unused required Cartesian-product entries | Resolved - d2a41a7; action semantics fixed; 41 reserved catalogue codes documented |
| RBAC-010 | Medium | No audit diff UI; password reset lacks non-secret before/after; denied RBAC actions disappear on rollback | Incomplete explicit event metadata and audit presentation. Add safe event diffs and durable denial logging | Fixed - 58d3b23, a1a348f; actor/diff/denial/JSON tests and R4.9 |
| RBAC-011 | High | Real isolated GoTrue login succeeds with ES256, but `/auth/me` returns 401 when a legacy JWT secret is also configured | `verify_token` forces HS256 whenever the legacy secret is nonempty. Select only trusted HS256 or asymmetric JWKS algorithms without algorithm confusion | Fixed - 4331c63; algorithm regressions and real ES256 Auth flows |

## Boundaries and contradictions

- The required Cartesian-product catalogue necessarily includes actions with no corresponding business endpoint. They are inventoried, not deleted or backed by invented features.
- `/auth/me` is authenticated self-bootstrap, not a business-module read. Requiring module permission would lock out the required no-permission-user case; it remains explicitly documented in route coverage.
- Roles currently have no active flag. An inactive-role feature is not invented; nonexistent roles are rejected.
- No public/demo user credentials or existing remote staff records are test targets.

## Phase B final verification

The initial report preceded implementation. Total findings after the ES256 issue was reproduced: **4 Critical, 5 High, 2 Medium**. All Critical/High findings are closed. The mandatory full permission matrix is retained; 41 unsupported/reserved action codes remain inventoried rather than backed by invented business features.

| Requirement | Final result | Executed evidence |
|---|---|---|
| 1. Super Admin creates custom roles | PASS | Role CRUD/name validation tests; R4.1 creates Accounts through the UI |
| 2. Module/action permission matrix | PASS | Dynamic 84-code catalogue, three matrix interaction tests, R4.1/R4.7/R4.8 |
| 3. Immediate permission/role changes | PASS | Same-token API revoke/re-add/role-change checks; focus/403 and stale-snapshot RTL; R4.2/R4.4 |
| 4. Staff/password/role/activation management | PASS | Real Auth create/login/reset/atomic-fault tests; validation/filter/pagination cases; R4.1/R4.3-R4.6 |
| 5. Unique locked system role and last admin | PASS | Raw SQL rename/unlock/revoke/move/delete/demote/truncate tests; future-permission grant test; R4.8 |
| 6. API, RLS and React enforcement | PASS | All-route anonymous/no-grant/view-only checks, 90 positive calls, untrusted SQL role regressions, seven-role R3 matrix and real-token direct denials |
| 7. Actor and before/after audit | PASS | Real Auth audit assertions, durable denied attempts, date/UUID JSON serialization regression, R4.9 specific staff/role/assignment events and UI diff |

| Area | Final result | Evidence |
|---|---|---|
| R1 live schema and catalogue | PASS | evidence/schema-current.json; 84 codes, composite role/grant PK, canonical role uniqueness, RLS/policies/triggers/security functions |
| R2 API and real Auth | PASS | 81 backend tests; evidence/positive-route-matrix.json; every authenticated route has a successful valid-data request |
| R2 private Storage | PASS | Actual private upload and signed-URL byte verification in the route matrix; enabled legacy real Storage round trip, no skip |
| R3 React | PASS | 64 frontend tests; build/type/lint; real seven-role UI matrix with job tabs, controls and forbidden routes |
| R4 real-browser scenarios | PASS | All nine scenarios below; real backend, PostgreSQL, Auth and browser; serial, no retries |
| Credentials and browser errors | PASS | Service credential absent from build; known private credentials absent from evidence/logs/bundle; expected permission HTTP errors distinguished from page/console errors |
| CI | Configured | Dedicated rbac job runs the same run_all.py command with local Supabase and uploads sanitized browser evidence; hosted CI was not invoked from this session |

| Scenario | Result | Screenshot / additional evidence |
|---|---|---|
| R4.1 Accounts role/staff/login/read scope | PASS | e2e-rbac/R4-1-forbidden.png |
| R4.2 live grant and revoke | PASS | e2e-rbac/R4-2-live-revoke.png; real staff-token invoices API denial |
| R4.3 Stores inward/outward and restrictions | PASS | e2e-rbac/R4-3-stores-restricted.png; real job-edit/audit API denials |
| R4.4 role switch mid-session | PASS | e2e-rbac/R4-4-role-switch.png |
| R4.5 deactivate/reactivate | PASS | e2e-rbac/R4-5-inactive.png |
| R4.6 password reset | PASS | e2e-rbac/R4-6-password-reset.png; old login rejected, new login accepted |
| R4.7 privilege escalation | PASS | e2e-rbac/R4-7-delegation.png; UI and direct API checks |
| R4.8 last admin and second-admin demotion | PASS | e2e-rbac/R4-8-last-admin.png; bootstrap owner restored after the scenario |
| R4.9 audit actor, target and diff | PASS | e2e-rbac/R4-9-audit-diff.png; sanitized R4-9-audit-trace.zip; specific create/activate/deactivate/reset/permission/assignment assertions |

The full positive matrix additionally exposed audit date/UUID serialization and joined-row search projection failures. They were corrected under RBAC-010 and RBAC-004 and retained as regressions. The later SQL-role probe failed before the RBAC-003 follow-up and passes after explicitly limiting server-identity trust.

Exact command from the repository root:

    backend\.venv\Scripts\python.exe backend/tests/audit/run_all.py

Prerequisites and environment isolation: [RBAC_RUNBOOK.md](RBAC_RUNBOOK.md). Human verification: [the ten-step script](RBAC_MANUAL_TEST.md). Actual UI observations: [RBAC_UI_MATRIX.md](RBAC_UI_MATRIX.md).

Full source, test, documentation and generated-evidence file inventory: [RBAC_CHANGED_FILES.md](RBAC_CHANGED_FILES.md).

No Critical or High RBAC issue remains open. The authenticated self-bootstrap endpoint /auth/me deliberately requires no business grant; health is public. Document access adds linked-record read gates and archive/restore adds the parent module's edit gate. These are documented in the runbook and positive matrix, not bypassed to obtain green results.

Remaining work outside this RBAC verdict is recorded in [BACKLOG.md](BACKLOG.md), including reserved catalogue actions, broader accessibility/concurrency testing, dependency advisories and the existing Production update-history route gap. This audit does not certify every manufacturing workflow or a deployed remote environment.
