# CR2A code health

The seven `ignore_errors = true` mypy module exclusions were removed. All application and script modules now run under the existing strict configuration. The Production screen's `@ts-nocheck` was removed while correcting its form/history contracts; there are no TypeScript `any` annotations or ignore directives in application source.

Removed wildcard model imports and the blanket Ruff exclusions in Phase 2/3 modules. Added explicit service/query/response types, typed dashboard records and JSON audit payloads, and bounded casts at SQLAlchemy's polymorphic attachment lookup and FastAPI's JSON encoder boundary. JWT key types cover the existing supported RSA/EC public keys and HMAC string, preserving the tested signature-verification behavior.

The only remaining application type suppression is `# type: ignore[import-untyped]` on the `openpyxl.Workbook` import in `backend/app/services/export_files.py`. The installed library does not publish typing metadata. The exception is restricted to this import; the export service itself is strictly checked and its CSV/XLSX bytes, formula handling and permissions have integration coverage. Adding a second set of external library stubs was unnecessary for this correction.

`backend/alembic/env.py` retains its precise `# noqa: F401` model-registration import: its side effect populates Alembic metadata. This is not a type-check exclusion.

Removed the obsolete unpaginated Phase 2 list function, legacy per-job production rollup, unused job-scoped stock argument, duplicate Accounts query implementation, client-side Accounts financial aggregation/filter/CSV helpers, and the unused `date-fns` frontend dependency. The dashboard still uses the shared presentation pagination helper. Financial formatting remains exact in paise; financial totals and filtered exports are server-owned. Replaced the obsolete frontend filter/CSV unit checks with presentation checks; their business assertions now run against PostgreSQL in the Accounts/export integration suites.

`coverage` is a development-only dependency so the requested backend coverage threshold can be reproduced and enforced. No new runtime dependency was introduced.
