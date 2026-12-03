# API overview

Base URL: `/api/v1`. All protected endpoints require `Authorization: Bearer <Supabase access token>`.

The implementation exposes `GET /auth/me`, role and permission management, user management and password reset; customer CRUD; job list/detail/create/update/status/dispatch; job tag CRUD; global and job-scoped invoice CRUD; filterable audit logs and job history; and `GET /dashboards/admin-overview`.

Phase 2 adds supplier/material/purchase-order endpoints, stores inward/outward/adjustment and stock-ledger endpoints, production stage templates/plans/stages/daily updates, quality inspections and clearance, and attachment request/list/delete endpoints. Inward accepts only `accepted_qty` into the ledger; outward locks/rechecks available stock and rejects negative balances. A PO status is derived from accepted inward quantities. Final clearance requires a passed final inspection.

Phase 3 adds read-only `/accounts/jobs`, `/accounts/invoices`, `/accounts/summary`; `/dashboards/management` and `/dashboards/production`; `/notifications`; `/search`; and permission-gated `/exports/jobs`, `/exports/invoices`, and `/exports/stock-transactions` with `fmt=csv|xlsx`. Export actions create an `EXPORT` audit event.

List endpoints accept `page`, `page_size` (1–100), `sort=field:asc|desc`, `q`, plus aggregate-specific filters. Responses use `{ items, total, page, page_size }`. Errors use `{ error: { code, message, details } }`.


## CR2A dashboard semantics

Admin overview delegates to the management snapshot: counts are jobs (not tags), delivery and production buckets include pending orders only (not completed, cancelled or dispatched). `active_order_value` is the same pending PO value as `orders_on_hand.value`.

`jobs.completed_at` records the transition to completed and is cleared on reopen. Migration 0016 backfills only completed jobs with an audited transition and reports unknown dates without guessing. Completion reports use this column, not live audit scans. IST month boundaries remain half-open.

`order_value_by_due_month` replaces the misleading `order_value_trend`; it is the value projection of `due_by_month`, not historical order intake.

Notifications remain computed, with stable IDs and no persisted read state. Job notification `created_at` is the linked job's last recorded change (`updated_at`), not a notification insertion time. Stock notification `created_at` is the most recent ledger movement; refreshing does not change it. Due-soon alerts exclude dispatched jobs. Stock calculations include adjustments and use the same global balance query as issue checks and Stores.


## CR2A list contracts

Business collection routes return `{items,total,page,page_size,summary}`. `page` starts at 1; `page_size` defaults to 20 and cannot exceed 100. `summary`, when present, covers all matching records, not just the current page. This applies to suppliers, materials, POs, Stores balances/transactions, production and quality jobs, production tag/stage/update lists, inspections, Accounts jobs/invoices/clients, notifications, attachment lists/contexts, and staff role options/assignable roles. Existing customer/job/invoice/staff/role/audit collections keep their paginated contract. The finite permission catalogue remains grouped metadata for the role matrix.

Use `q` for server-side lookup; slash identifiers are URL-encoded, never used as record paths. Record paths use UUIDs. Master pickers search the server; they no longer depend on the first 100 rows. Document and stage catalog selectors that require a complete finite context use the paginated all-rows helper rather than silently truncating at 100.

Accounts filters are `q`, `customer_id`, `client` (display-name compatibility), `status`, `delivery_from`, `delivery_to`, `invoice_from`, `invoice_to`, `invoiced`, `job_id` and `scheduled`. Financial totals aggregate non-deleted invoices before joining jobs. `/accounts/summary` supplies global or filtered job counts, invoice counts/values, remaining values and next delivery. Invoice-date filtering selects matching jobs but their financial balances remain lifetime totals.


## CR2A job search and print

`GET /search?q=...&page=1&page_size=12` requires `jobs.view` and returns a Page of job identities. Search matches Job Number, non-deleted tag number and PO reference using EXISTS to avoid duplicate jobs. Slash text belongs in the encoded query; returned UUIDs are used for navigation.

Ctrl/Cmd+K and the header button open the same permission-aware search dialog, retaining module shortcuts. `/jobs/:id/print` is an authenticated, `jobs.view`-guarded route outside the main layout. It uses the existing job-detail API and includes invoice sections only with `invoices.view`; print CSS removes controls and navigation chrome.

The reported successful-save discard prompt did not reproduce at the CR2A baseline: commit b1cd418 already resets/marks saved state before navigation. Its actual Create Job regression remains passing, including after the manual-number requirement.


## CR2A audited filtered exports

Accounts downloads use `GET /exports/accounts` with the exact Accounts filters above, `fmt=csv|xlsx` and `report=jobs|invoices`. Both report types require `accounts.export` and append `ACCOUNTS_EXPORT` with structured filters, report type and row count. The browser saves the generated API file; it no longer assembles a local CSV from the current page.

`GET /exports/stock-transactions` accepts `q`, `txn_type=inward|outward|adjustment`, `job_id`, `material_id`, `date_from` and `date_to` in addition to `fmt`. The same transaction query backs the Stores ledger and export. Date ranges are inclusive and reversed ranges reject with 422. `stores.export` is required and the `EXPORT` audit records the applied filters. The export centre exposes supported stock filters. Files retain the existing formula escaping, content-type checks and safe server filename handling.

## CR2A final compatibility notes

Release API and frontend together after migrations 0013..0016. Every business collection uses `{items,total,page,page_size}` (max page_size 100); matching `summary` is independent of the displayed page. Permission catalogue groups are finite metadata, not record pickers. Job detail remains an object. Searchable customer, job, supplier, material and PO selectors use server-side `q` rather than assuming the first 100 contain every record.

PO edits also reject removing a received material or lowering its ordered quantity below accepted receipts (`409 RECEIPT_EXCEEDS_ORDERED`), preserving the same receipt invariant after edits. Manufacturing days are an integer or null. Job Number must be explicitly supplied; blank/null/missing values return `422 VALIDATION_ERROR` with `Job Number is required`.

Direct Supabase REST is not a business-data API: authenticated SELECT grants are constrained by backend-only RLS; no anonymous or authenticated client can read business records or write them directly. FastAPI performs current role/permission checks on every request. Local integration checks enumerate all public tables, views, sequences and functions and test HTTP reads/writes.
