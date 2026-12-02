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
