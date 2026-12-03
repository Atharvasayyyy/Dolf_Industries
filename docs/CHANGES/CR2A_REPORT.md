# CR2A final verification report

Scope: CR2A only, against the existing as-built baseline and commit `b1cd418`. No deployed database connection or change; no CR2B implementation, push or deployment. Work used guarded disposable local PostgreSQL/Supabase projects (DB ports 15422 and 16422). Shared demo services were not reconfigured.

## Acceptance

Final verification results are from the completed sequential `backend/tests/audit/run_all.py` run. All requested behaviors have targeted regressions. Existing dynamic per-request RBAC and append-only audit protections remain enabled.

<!-- RESULTS -->
| Check | Result |
| --- | --- |
| Real PostgreSQL + Supabase Auth/private Storage backend suite | **176 passed, 0 failed, 0 skipped** |
| Backend statement coverage | **96.77%** (baseline 95.68%; enforced fail-under 95.68) |
| Frontend components/unit tests | **89 passed**, 21 files |
| Real browser flows | **11 passed**, including A4/A5/A9/A12 and live RBAC workflows |
| Ruff / strict mypy | Passed; **48 application/script modules** |
| ESLint / TypeScript / production build | Passed |
| Bundle, service log and browser-evidence credential scan | Passed |
| Unexpected browser page/console errors | None; intentional authorization-failure responses are expected by permission tests |
| Full sequential runner | Exit 0; all configured checks passed |

The only advisories are the existing large bundle chunk, SDK deprecations and React Router future flags recorded in the backlog. Initial overlapping disposable Auth runs interfered with administrator fixtures; that fixture was restored and the complete runner was repeated sequentially to the clean results above.
<!-- /RESULTS -->

## Items and commits

Each numbered item has one commit. Security follow-up was folded into A1; A15 includes the acceptance-discovered PO-edit invariant regression and correction.

<!-- COMMITS -->
| Item | Commit | Result and evidence |
| --- | --- | --- |
| A1: REST security boundary | `a4f3c03` | Catalog and real REST reproduction showed view exposure; all 22 tables, 1 view and 12 functions now checked. Authenticated reads are also blocked by restrictive RLS; backend owner remains functional. |
| A2: Idempotent demo seed | `fd483bf` | Real seed on a new migrated DB; the prior NULL test-certificate insert is replaced by a model default. Two runs have identical entity counts. |
| A3: Migration readiness | `888b4b9` | Readiness detects current head and deliberately drifted revision; Docker checks readiness. Deployment upgrade/rollback instructions supplied without using the deployed DB. |
| A4: Production update history | `59b1681` | Previously GET returned 405. Real API pagination/date tests and browser history navigation now pass. |
| A5: Clean mutation contracts | `fb74636` | Loaded metadata formerly caused 422; explicit fields and shared optional-value normalization preserve strict schemas. All requested mutation cycles and browser plan re-save covered. |
| A6: PO and receipt integrity | `679fe2f` | Unordered/zero-ordered receipts, duplicate lines, concurrent receipt limits, CI identities and edit recomputation covered. Acceptance additionally caught PO edits reducing accepted quantities; guard and regression added in A15. |
| A7: Global stock integrity | `48a41db` | Cross-job and concurrent over-issue reproduced, then rejected under the material lock. Signed adjustments feed the shared stock balance and notifications; negative resulting stock rejected. |
| A8: Closed-job write matrix | `af2b7d6` | Shared scope helper now gates every linked mutation; 60 status/scope cases assert the exact message. Cross-tag inspection edits reject. |
| A9: Manual Job Numbers | `5608244` | Blank/null/missing/whitespace fail; manual slash identifiers remain unchanged. Wizard and actual API never auto-assign a number. |
| A10: Consistent dashboards and completion | `c788a71` | Shared job-based definitions, persisted completion dates, IST boundary fixtures, dispatched exclusion and stable notification timestamps. Misleading trend renamed. |
| A11: Paginated lists and server search | `087607a` | Unknown master edits return standard 404. 200-record fixtures assert bounded query counts and correct Page metadata; pickers find records beyond 100. |
| A12: Command palette and print | `2d1d782` | Real keyboard job search with slash identifiers navigates by UUID; print route has no navigation chrome and uses permission-aware sections. Successful-save discard issue did not reproduce at baseline; regressions retained. |
| A13: Audited filtered exports | `b0a5c23` | Accounts uses server query/filter/export and required permission; stock export reuses ledger filters. File bytes, safe download handling and structured audits tested. |
| A14: Strict types and code cleanup | `ea86838` | Seven mypy ignore_errors exclusions removed; 48 modules strictly checked. Dead query/aggregation paths and date-fns removed. One existing openpyxl import suppression explicitly justified in code-health note. |
| A15: Regression acceptance and documentation | `this report commit` | Real PostgreSQL/Auth/Storage integration, frontend tests, browser flows, migration preflight/rollback fixtures, rule register, deployment guidance and this report. |
<!-- /COMMITS -->

A12 successful-save discard prompt: **not reproducible** at the initial baseline (`b1cd418` already reset/marked saved state before navigation). The actual wizard component test still asserts no prompt after success; the new real browser flow also verifies successful navigation and no dialog. No claim that it was newly fixed here.

All other items were reproduced with the baseline behavior or first expressed as failing regressions, then corrected. The last acceptance pass additionally reproduced a PO edit reducing/removing already accepted quantities (both cases failed to raise); the final shared PO lock/validation rejects both without altering line data. The security HTTP test deliberately uses nonempty writes and impossible identity predicates: empty PATCH bodies can be successful no-ops in PostgREST and do not prove write privilege.

## Migrations and data touched

| Revision | Schema/security changes | Business data affected locally |
| --- | --- | --- |
| 0013 | Public REST ACLs, restrictive authenticated policies, security-invoker option on every ordinary view, creator defaults; private rollback snapshot | 0 business rows. Discovery DB: 22 public tables, 1 view, 12 functions; 372 private rollback command rows captured. Backend role still reads/writes through FastAPI. |
| 0014 | Integer/nonnegative manufacturing duration and completion-date constraints, with offending UUID preflight | 0 rows changed. Dedicated fixture inserts 1 invalid fractional-duration plan; upgrade aborts with its UUID and revision stays 0013; explicit test correction then succeeds. |
| 0015 | CI GRN, PO and supplier indexes; required trimmed inward GRN | 0 rows changed. Duplicate supplier, PO and GRN pairs plus blank/untrimmed GRNs abort with exact offending IDs and preserve records/revision. Tests explicitly correct fixtures before retrying. |
| 0016 | Nullable jobs.completed_at and latest reliable completed-transition backfill | Original isolated upgrades: 0 backfilled / 0 unknown in both DBs. Acceptance fixture: 1 job backfilled from latest of 2 transition audit entries; 1 unknown job reported and left NULL, with no guessed date. |

Fresh and fixture-data upgrade paths pass. The real seed creates **2 customers, 3 jobs, 3 tags, 1 material, 1 supplier, 1 PO and 6 roles (system + 5 departments)** twice without duplication. Seeded records survive 0016 -> 0012 -> 0016. Completion fixtures preserve 2 jobs and 1 plan through the same round-trip. Rollback of 0013 restores prior grants/view options and therefore requires blocking REST until the correction is reapplied. The deployment checklist documents backup/restore testing, revision checks and operator verification.

## Existing tests changed and why

The following existing test bodies changed deliberately. New regression files/cases are additional coverage, not replacements. Shared mocks/fixtures in those files also adopted Page objects, stable backend summary values or persisted completion timestamps; unchanged permission and financial assertions remain.

### backend/tests/audit/test_rbac_auth.py

Assignable roles now returns a Page; inspect items, retaining the system-role exclusion assertion.

- `test_real_role_manager_cannot_touch_super_admin_or_create_privileged_staff`

### backend/tests/audit/test_rbac_module_scope.py

Collection responses now use items; scoped production/quality records still exclude financial and stock data.

- `test_quality_and_production_only_users_have_scoped_records_without_financial_or_stock_data`

### backend/tests/audit/test_rbac_positive_routes.py

Stage catalogue is paginated; setup and next sequence read items. Full positive route enumeration, permissions and real upload/download assertions retained.

- `test_every_route_accepts_its_required_permissions_with_valid_records`

### backend/tests/audit/test_rbac_security.py

Direct authenticated profile reads intentionally changed from own row to zero rows (FastAPI-only boundary). Custom test SQL roles now receive only explicitly required helper EXECUTE grants, since PUBLIC no longer does. Search ledger-leak assertion reads Page items and permits the new customer_name identity field while forbidding invoice ledger fields.

- `test_rbac_tables_are_read_only_for_authenticated_and_own_profile_only`
- `test_jobs_export_does_not_leak_the_invoice_ledger`
- `test_custom_untrusted_sql_role_cannot_forge_server_identity`

### backend/tests/integration/test_accounts.py

Accounts lists now return items; permission checks and actual database-derived monetary totals remain.

- `test_accounts_view_does_not_grant_invoice_mutations`

### backend/tests/integration/test_attachments.py

Attachment lists/contexts now return Page items; parent permissions, verified upload, signed download and reversible archive assertions retained.

- `test_upload_is_verified_before_listing_and_download_is_signed`
- `test_archive_is_audited_reversible_and_never_purges_storage`
- `test_direct_metadata_reads_also_require_parent_permissions`

### backend/tests/integration/test_management.py

Fixture writes persisted completed_at, preserving transition audit fixtures to prove dashboard independence from runtime audit scans. order_value_trend intentionally renamed order_value_by_due_month; hand-computed totals and query ceiling unchanged.

- `factory`
- `test_every_management_total_matches_database_and_no_n_plus_one`

### backend/tests/integration/test_notifications_exports.py

Notification collection is a Page; stable identifiers, refresh and read-only audit behavior retained.

- `test_notification_rules_and_refresh_are_read_only_and_stable`

### frontend/e2e/rbac.spec.ts

Stores Material/Job selectors intentionally became async server-search comboboxes; old selectOption calls replaced by searching and choosing real options. All staff/permission workflows retained.

- `R4.3 Stores Manager records inward/outward and has no job edit or audit`

### frontend/src/components/unsaved-changes.test.tsx

Actual wizard must now enter the required manual Job Number before creating; original no-discard-after-success assertion retained.

- `the actual job wizard navigates after creation without a discard popup`

### frontend/src/features/accounts/finance.test.ts

Removed obsolete client-only business aggregation/filter/CSV helpers and five dependent tests; retained and adapted the existing pagination test. The resulting six presentation tests cover precise paise/formatting/pagination. SQL totals, filters, CSV safety and audits are verified in PostgreSQL Accounts/filtered-export suites.

- `sums paise exactly and clamps each job independently`
- `combines client, status and delivery filters across both views`
- `invoice-date filtering never rewrites the lifetime job balance`
- `searches invoices, notes, clients and PO numbers`
- `pagination clamps stale pages after a smaller result set`
- `CSV preserves notes and neutralizes spreadsheet formulas`

### frontend/src/features/accounts/page.test.tsx

Mock server now returns filtered Page objects/summary and client search results; async pagination/filter assertions wait for the real query transition.

- `Accounts viewer gets real summary values and read-only invoice details with notes`
- `job pagination resets when client filters change and invoice filters follow job status`

### frontend/src/features/exports/page.test.tsx

Renamed/replaced the unsupported-filter assertion: stock export now supports the requested type/job/material/date filters; concurrent download protection remains.

- `stock export has no unsupported filters and concurrent download buttons are disabled`

### frontend/src/features/notifications/page.test.tsx

Mocks/filters now use server-paginated notifications rather than loading/filtering all alerts locally.

- `job alerts show all backend fields and stable refresh replaces duplicate records`
- `supports filters and pagination, and only links to permitted modules`
- `shows loading, empty, error and retry states without fabricating alerts`

### frontend/src/features/stores/permissions.test.tsx

Job identity in the ledger comes from permission-scoped transaction data; revocation clears labels. New Page mocks preserve that permission regression.

- `revoking Jobs read clears cached job labels while the Stores workspace remains open`

### frontend/src/operational-ui.test.tsx

Production fixtures now use paginated jobs/tags/stages/history and typed numeric manufacturing duration; existing job-selection/filter workflow retained.

- `production cards filter the existing planning board and job selection preserves the read workflow`

### frontend/src/ui-regression.test.tsx

Header search intentionally opens the accessible command palette; assertions interact with its dialog/listbox instead of the old inline module-only search.

- `workspace search filters permitted modules and navigates to the selected result`
- `does not suggest modules that the current user cannot access`

The `factory` entry above is a changed shared fixture, not a removed test. The five removed finance cases and the adapted pagination case are listed by their former names. Pure formatting/type-import changes are not listed as behavior changes. Existing endpoint/security tests were never weakened to permit missing permissions or business data leakage. No new skips or coverage exclusions were introduced; the complete real-Auth run has zero skips.

## Client assumptions and deferred work

- **To confirm with client:** completed jobs allow invoices and attachments for post-completion documentation, plus existing receipts/returns; role permissions still apply. Cancelled jobs block all linked mutations. Reopen is required before editing completed job/tag fields.
- Existing returns are common-stock adjustments with no job link; no new return workflow was invented.
- Missing completion evidence is reported and left NULL; dates need explicit client/operator confirmation.

See [backlog](BACKLOG.md) for CR2B common-stock/item-classification/quality lifecycle work, historical stock reconciliation, managed Supabase defaults and the existing bundle/deprecation advisories. No additional triggers, messaging automation or business workflow redesign was introduced.

## Exact rerun commands

From repository root in PowerShell, with Docker Desktop running, Supabase CLI 2.120.0 and Node/dependencies installed:

```powershell
# Complete isolated runner: starts/guards local Supabase, migrates, bootstraps,
# configures private Storage, checks types/lint/coverage, frontend/build,
# tests real Auth/Storage and browser flows, then scans outputs for credentials.
& .\backend\.venv\Scripts\python.exe .\backend\tests\audit\run_all.py
```

To repeat individual checks against the same guarded disposable environment:

```powershell
$cr2aPython = (Resolve-Path .\backend\.venv\Scripts\python.exe).Path
& $cr2aPython .\backend\tests\audit\rbac_runtime.py $cr2aPython -m alembic upgrade head
& $cr2aPython .\backend\tests\audit\rbac_runtime.py $cr2aPython -m coverage run -m pytest -q --tb=short
Push-Location backend
& $cr2aPython -m coverage report
& $cr2aPython -m ruff check .
& $cr2aPython -m mypy app scripts
Pop-Location
npm --prefix frontend run lint
node --max-old-space-size=512 frontend/node_modules/typescript/bin/tsc -p frontend/tsconfig.json --noEmit --incremental false
npm --prefix frontend test -- --maxWorkers=1
npm --prefix frontend run build
# Run AFTER backend tests finish; both exercise administrator lifecycle in the same disposable DB.
& $cr2aPython .\backend\tests\audit\rbac_runtime.py $cr2aPython tests/audit/run_browser.py
```

Install the locked backend dev dependencies (including coverage) and `npm ci --prefix frontend` first when using a fresh checkout. The full runner bootstraps private credentials into a temp file; never print that file or use a deployment URL. It uses separate API 18000/frontend 15173 services and shuts down only those processes. Keep the shared application/tunnel services separate. One verification runner per disposable Auth database at a time.

Commit inventory can always be reproduced with `git log --reverse --format="%h %s" b1cd418..HEAD`. A15 is the commit containing this report; its hash is supplied in the final chat to avoid embedding a self-referential hash.

## Files modified

124 tracked files added or changed by CR2A (generated logs/screenshots/runtime probes excluded):

- `.github/workflows/ci.yml`
- `backend/alembic/versions/0013_rest_boundary.py`
- `backend/alembic/versions/0014_plan_dates.py`
- `backend/alembic/versions/0015_receipt_identifiers.py`
- `backend/alembic/versions/0016_job_completion.py`
- `backend/app/api/v1/access.py`
- `backend/app/api/v1/attachments.py`
- `backend/app/api/v1/audit.py`
- `backend/app/api/v1/customers.py`
- `backend/app/api/v1/dashboard.py`
- `backend/app/api/v1/invoices.py`
- `backend/app/api/v1/jobs.py`
- `backend/app/api/v1/phase2.py`
- `backend/app/api/v1/phase3.py`
- `backend/app/core/errors.py`
- `backend/app/core/logging.py`
- `backend/app/core/security.py`
- `backend/app/deps/auth.py`
- `backend/app/deps/permissions.py`
- `backend/app/main.py`
- `backend/app/models/entities.py`
- `backend/app/models/phase2.py`
- `backend/app/repositories/admin.py`
- `backend/app/repositories/phase2.py`
- `backend/app/repositories/stock.py`
- `backend/app/schemas/admin.py`
- `backend/app/schemas/phase2.py`
- `backend/app/schemas/phase3.py`
- `backend/app/schemas/stock_filters.py`
- `backend/app/services/accounts.py`
- `backend/app/services/admin.py`
- `backend/app/services/attachments.py`
- `backend/app/services/denial_audit.py`
- `backend/app/services/export_files.py`
- `backend/app/services/job_rules.py`
- `backend/app/services/lists.py`
- `backend/app/services/management.py`
- `backend/app/services/payload_access.py`
- `backend/app/services/phase2.py`
- `backend/app/services/phase3.py`
- `backend/app/services/rbac.py`
- `backend/app/services/readiness.py`
- `backend/app/utils/pagination.py`
- `backend/pyproject.toml`
- `backend/scripts/seed_demo.py`
- `backend/tests/audit/run_all.py`
- `backend/tests/audit/test_rbac_auth.py`
- `backend/tests/audit/test_rbac_module_scope.py`
- `backend/tests/audit/test_rbac_positive_routes.py`
- `backend/tests/audit/test_rbac_security.py`
- `backend/tests/integration/conftest.py`
- `backend/tests/integration/test_accounts.py`
- `backend/tests/integration/test_attachments.py`
- `backend/tests/integration/test_completion_notifications.py`
- `backend/tests/integration/test_cr2a_migrations.py`
- `backend/tests/integration/test_filtered_exports.py`
- `backend/tests/integration/test_global_stock.py`
- `backend/tests/integration/test_job_search.py`
- `backend/tests/integration/test_job_write_matrix.py`
- `backend/tests/integration/test_list_contracts.py`
- `backend/tests/integration/test_management.py`
- `backend/tests/integration/test_manual_job_number.py`
- `backend/tests/integration/test_mutation_contracts.py`
- `backend/tests/integration/test_notifications_exports.py`
- `backend/tests/integration/test_plan_validation.py`
- `backend/tests/integration/test_production_history.py`
- `backend/tests/integration/test_readiness.py`
- `backend/tests/integration/test_receipts.py`
- `backend/tests/integration/test_rest_boundary.py`
- `backend/tests/integration/test_seed_demo.py`
- `backend/uv.lock`
- `deploy/docker-compose.yml`
- `docs/API.md`
- `docs/ASSUMPTIONS.md`
- `docs/AS_BUILT/04_business_rules.md`
- `docs/CHANGES/BACKLOG.md`
- `docs/CHANGES/CR2A_CODE_HEALTH.md`
- `docs/CHANGES/CR2A_REPORT.md`
- `docs/DEPLOYMENT.md`
- `frontend/e2e/rbac.spec.ts`
- `frontend/package-lock.json`
- `frontend/package.json`
- `frontend/src/app/layout.tsx`
- `frontend/src/app/router.tsx`
- `frontend/src/components/async-search-select.test.tsx`
- `frontend/src/components/async-search-select.tsx`
- `frontend/src/components/attachment-panel.test.tsx`
- `frontend/src/components/attachment-panel.tsx`
- `frontend/src/components/command-palette.test.tsx`
- `frontend/src/components/command-palette.tsx`
- `frontend/src/components/forms/entity-form.tsx`
- `frontend/src/components/job-documents.tsx`
- `frontend/src/components/pagination.tsx`
- `frontend/src/components/unsaved-changes.test.tsx`
- `frontend/src/features/accounts/finance.test.ts`
- `frontend/src/features/accounts/finance.ts`
- `frontend/src/features/accounts/page.test.tsx`
- `frontend/src/features/accounts/page.tsx`
- `frontend/src/features/dashboard/overview.test.tsx`
- `frontend/src/features/exports/download.test.ts`
- `frontend/src/features/exports/download.ts`
- `frontend/src/features/exports/page.test.tsx`
- `frontend/src/features/exports/page.tsx`
- `frontend/src/features/jobs/detail.tsx`
- `frontend/src/features/jobs/edit.tsx`
- `frontend/src/features/jobs/print.test.tsx`
- `frontend/src/features/jobs/print.tsx`
- `frontend/src/features/jobs/wizard.tsx`
- `frontend/src/features/notifications/page.test.tsx`
- `frontend/src/features/notifications/page.tsx`
- `frontend/src/features/procurement/page.tsx`
- `frontend/src/features/production/page.tsx`
- `frontend/src/features/quality/page.tsx`
- `frontend/src/features/stores/page.tsx`
- `frontend/src/features/stores/permissions.test.tsx`
- `frontend/src/features/stores/stock-filters.tsx`
- `frontend/src/features/users/manage.tsx`
- `frontend/src/lib/api.test.ts`
- `frontend/src/lib/api.ts`
- `frontend/src/lib/types.ts`
- `frontend/src/operational-ui.test.tsx`
- `frontend/src/rbac-ui.test.tsx`
- `frontend/src/styles.css`
- `frontend/src/ui-regression.test.tsx`
