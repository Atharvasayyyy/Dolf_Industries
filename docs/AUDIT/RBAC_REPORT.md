# RBAC verification report

## Phase A verdict: NOT READY

Initial findings: **4 Critical, 4 High, 2 Medium**. No application files were changed during Phase A; only audit tests and `docs/AUDIT/` were added. Existing UI work predates this audit and is not part of these findings.

Baseline: frontend **55 passed**; backend **32 passed, 1 skipped** on disposable migrated Postgres. Security reproductions initially produced **12 failed / 5 passed**; the additional invoice-export leak reproduction is retained in the same evidence file. Missing management controls are reproduced by two RTL tests. See the exact commands in `RBAC_RUNBOOK.md`, raw output in `RBAC_PHASE_A_TESTS.txt` and `RBAC_PHASE_A_UI.txt`, live catalogs in `evidence/schema-before.json`, and all **85 OpenAPI operations** in `RBAC_ROUTES.md`.

## Seven requirements

| # | Requirement | Phase A result | Evidence | Resolution |
|---|---|---|---|---|
| 1 | Super Admin creates custom roles | FAIL | Roles screen has no create control; `rbac-ui.test.tsx` first test | Pending |
| 2 | Per-module/action permission matrix | FAIL | Roles screen only lists roles; no editor; live catalogue has 84 codes | Pending |
| 3 | Immediate role changes without re-login | PARTIAL | `test_permissions_and_role_changes_take_effect_on_next_request` passes; no frontend 403 invalidation | Pending |
| 4 | Staff creation/password/role/reset/activation | FAIL | Users screen only lists; `rbac-ui.test.tsx` second test; backend methods exist but delegation is unsafe | Pending |
| 5 | Locked unique system role and last admin | FAIL | Raw SQL rename, unset-system, revoke/move grants and deactivate last admin succeed | Pending |
| 6 | API + RLS + frontend enforcement | FAIL | Delegated grants/assignments succeed; forged SQL app identity passes has_permission; jobs export leaks invoice totals | Pending |
| 7 | Audit actor and before/after for every RBAC action | PARTIAL | Live audit triggers exist, but password-reset event has no before/after; audit UI does not expose diffs; denied escalation not logged | Pending |

## R1–R4 evidence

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

| ID | Severity | Finding / reproduction | Root cause / proposed fix | Status |
|---|---|---|---|---|
| RBAC-001 | Critical | A role manager PUTs another role with audit.view, edits own role, assigns Super Admin; 200 instead of denial | `services/admin.py` only validates permission IDs, not actor scope. Resolve current actor from DB; forbid own role edits, system targets and unheld grants/assignments | Open |
| RBAC-002 | Critical | Raw SQL renames/unlocks system role, deletes/moves its grants, deactivates last admin | No DB invariant triggers. Add immutable system-role/grant checks, one-system-role uniqueness, serialized last-admin trigger | Open |
| RBAC-003 | Critical | SET ROLE authenticated, clear JWT subject, set app.current_user_id=admin; has_permission returns true | RLS identity resolver trusts app GUC before JWT subject. Restrict trusted app identity to server connection context | Open |
| RBAC-004 | Critical | jobs.view + jobs.export exports invoiced_total and actual invoice amount without invoices.view | Jobs export reuses Accounts DTO. Redact forbidden nested data consistently from export/dashboard payloads | Open |
| RBAC-005 | High | Case-variant roles coexist; role_permissions PK is id; higher actions lack view | Missing DB constraints and dependency normalization. Add CI uniqueness/composite key and view implication in API/UI/seed | Open |
| RBAC-006 | High | Custom-role user deactivates self; delegated reset/create protections incomplete | Staff service lacks caller/target comparison. Add self, scope, Super Admin restrictions; prove real Auth compensation/atomicity | Open |
| RBAC-007 | High | No create/edit/delete role matrix or create/edit/reset staff UI | List-only pages. Implement required management controls with dynamic catalogue, assignable roles, locked/self guards, confirmations and unsaved-change handling | Open |
| RBAC-008 | High | 403 does not refresh permissions; inactive profile leaves a workspace error; ungated module actions visible | No shared 403 invalidation; incomplete Can/usePermissions coverage. Update session refresh and every action/tab/route affordance | Open |
| RBAC-009 | Medium | 43 dead catalogue codes; DELETE tag uses edit; account export UI uses jobs/invoices export instead of accounts.export | Route/permission semantics drift. Correct supported actions; document intentionally unused required Cartesian-product entries | Open |
| RBAC-010 | Medium | No audit diff UI; password reset lacks non-secret before/after; denied RBAC actions disappear on rollback | Incomplete explicit event metadata and audit presentation. Add safe event diffs and durable denial logging | Open |
| RBAC-011 | High | Real isolated GoTrue login succeeds with ES256, but `/auth/me` returns 401 when a legacy JWT secret is also configured | `verify_token` forces HS256 whenever the legacy secret is nonempty. Select only trusted HS256 or asymmetric JWKS algorithms without algorithm confusion | Open — reproduced by all three real Auth setup failures |

## Boundaries and contradictions

- The required Cartesian-product catalogue necessarily includes actions with no corresponding business endpoint. They are inventoried, not deleted or backed by invented features.
- `/auth/me` is authenticated self-bootstrap, not a business-module read. Requiring module permission would lock out the required no-permission-user case; it remains explicitly documented in route coverage.
- Roles currently have no active flag. An inactive-role feature is not invented; nonexistent roles are rejected.
- No public/demo user credentials or existing remote staff records are test targets.

## Phase B

Report created before fixes. Each correction must have its own `RBAC-<id>:` commit and retained regression evidence. Resolution updates and R4 results belong here after execution. Until every Critical/High finding is closed and R4.1–R4.9 pass, the verdict remains **NOT READY**.
