# Notifications and exports

## Notification centre

`/notifications` uses the existing `GET /api/v1/notifications` endpoint and requires
`dashboard.view`. Job links additionally require `jobs.view`. Existing stock
alerts are retained and shown only with `stores.view`.

The existing rules are unchanged: overdue jobs use `is_delayed` (past delivery date,
not completed/cancelled, not dispatched); upcoming jobs have a delivery date from
today through seven days ahead, inclusively, and are not completed/cancelled.
The existing upcoming rule does not separately exclude dispatched jobs.
Dates use Asia/Kolkata. No additional notification triggers or external messaging
are introduced.

Alerts are computed from source records, not inserted on refresh. Existing IDs are
stable per job/type. The UI replaces its query snapshot and deduplicates IDs rather
than appending records. Created dates for job alerts are the existing API's source
job update timestamp, which is explained on the page.

Although the response has a default `read: false` field, no persistence or mark-read
endpoint exists. The UI explains that read/unread tracking is unavailable and does
not invent local-only state or present every refresh as a new unread event.

## Export centre

The route, sidebar, module search and homepage fallback support users with any of:

| Export | Permission | Supported filters |
| --- | --- | --- |
| Jobs | `jobs.export` | `q`: job, client or PO number |
| Invoices | `invoices.export` | `q`: invoice, job or client |
| Stock transactions | `stores.export` | None |

View permission alone does not grant export access. Each card checks its own
permission and each endpoint retains its existing server permission guard.
No role permissions are automatically changed.

Existing endpoints generate CSV or XLSX (`fmt=csv` / `fmt=xlsx`). Unsupported
formats return 422. Empty datasets retain their normal column headers. Stock
exports preserve zero quantities and include adjustment quantities, units and
material/job labels. Existing export audit logging remains in place.

Downloads use the authenticated response body, including a single expired-session
refresh attempt. The UI verifies the response MIME type, uses the server filename
with a safe fallback, releases object URLs, and reports preparation, failure or
download initiation. Browser cancellation cannot be detected after initiation.
CSV text that could execute as a spreadsheet formula is escaped; XLSX string cells
are explicitly literal. Normal negative numeric quantities remain numeric text.
`Content-Disposition` is exposed to cross-origin frontend requests.

## Verification

- PostgreSQL integration tests cover rule boundaries, stable refresh IDs, no alert
  writes, per-export permissions, real CSV/XLSX responses, notes, deleted invoices,
  empty headers, zero/negative quantities and formula text.
- Frontend tests cover filters, pagination, permission-aware navigation and cards,
  duplicate alert IDs, loading/retry, session refresh, response bytes, MIME errors,
  filenames and object URL cleanup.
- Browser checks verified notification refresh and desktop/narrow layouts, export
  light/dark layouts, the CSV save prompt, and a saved XLSX file with valid headers.
  The live database was empty; populated record cases use disposable PostgreSQL.
