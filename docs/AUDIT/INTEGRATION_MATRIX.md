# Frontend/backend integration audit

| Screen/action | Component | Endpoint | Permission | Evidence/status |
|---|---|---|---|---|
| Login | `features/auth/login.tsx` | Supabase `signInWithPassword` | Auth | PASS: source inspected; no sign-up link |
| Jobs list | `features/jobs/list.tsx` | `GET /jobs` | `jobs.view` | PASS: TanStack Query/API client wiring |
| Create job | `features/jobs/wizard.tsx` | `POST /jobs` | `jobs.create` | PASS: source inspected; backend integration tests |
| Job detail/dispatch | `features/jobs/detail.tsx` | `GET /jobs/{id}`, `POST /jobs/{id}/dispatch` | `jobs.view/edit` | PARTIAL: Materials/Production/Quality/Files tabs are not integrated into detail component |
| Customers | `features/customers/page.tsx` | `/customers` CRUD | `customers.*` | PASS: source inspected |
| Invoices | `features/invoices/page.tsx` | `GET /invoices` | `invoices.view` | PARTIAL: list is wired; create/edit UI is absent |
| Procurement/Stores/Production/Quality | `components/future-page.tsx` | Phase 2 read endpoints | module `.view` | PARTIAL: generic JSON workspace; forms/detail workflows are not fully represented |
| Accounts | `components/future-page.tsx` | `/accounts/jobs`, `/accounts/summary` | `accounts.view` | PARTIAL: summary is wired; invoice tab/export UI absent |
| Dashboards | `features/dashboard/overview.tsx` | `/dashboards/admin-overview` | `dashboard.view` | PARTIAL: management/production dashboard pages are not wired |
| Exports | no dedicated export component | `/exports/*` | `export` | FAIL: backend jobs/invoices/stock endpoints exist; UI export buttons and all requested export types are absent |
| Notifications | no bell component | `/notifications` | `dashboard.view` | FAIL: backend endpoint exists; frontend bell/dropdown absent |

This matrix is intentionally evidence-based and records gaps found during the Phase A audit rather than treating route existence as end-to-end integration.
