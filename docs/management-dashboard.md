# Management dashboard

`GET /api/v1/dashboards/management` requires `dashboard.view`. The frontend makes
one request for its summaries, charts and drill-down lists. Refresh uses the same
endpoint; no request is made per job. The production endpoint uses the same rules.

Supported filters: `q` (job number), `customer_id`, `status`, `department`,
`date_from`, `date_to`. Dates filter the job's delivery date, inclusively, across
every dashboard figure. Department matches jobs with outward stores issues to
`production`, `por`, or `site`; material quantities then include only that department.
With no department selected, all outward issues are included. Client choices remain
available even when other filters produce no matching jobs.

## Definitions

- Total orders and PO value include every matching job, including closed jobs.
- Orders on hand exclude completed, cancelled and dispatched jobs.
- Delivery buckets use Asia/Kolkata calendar boundaries, including year changes.
  This month, next month, later, before this month, and undated partition pending
  jobs. The chart shows the current and next eleven calendar months, by year/month.
- Production buckets use non-deleted equipment tags only. In production takes
  precedence over planned. All tags must have completed plans for a job to count
  as production finished. Otherwise it is not taken up. Closed/dispatched jobs
  never enter pending production buckets. A pending job appears in exactly one
  production bucket; finished production awaiting job closure is shown separately.
- Completion dates come from the latest recorded transition into completed in
  the existing job audit log. Subsequent edits do not move the completion month.
  Completed jobs without a recorded transition remain in the completed total and
  are explicitly excluded from monthly performance. Delivery dates and generic
  update dates are never substituted for completion dates.
- Last month's completed and dispatched list requires both events in last month.
  This month's completed list uses the completion date, through today.
- Stage names include all stages currently in progress across active tags, with
  duplicate names removed. Progress is completed tag stages / recorded tag stages.
- Material consumption uses outward stores issues, grouped by unit of measure.
  This is issued quantity, not a claim of measured physical consumption. Unlike
  units are never added. Days since start uses the earliest recorded actual start
  across active tags and India today's date. Missing starts remain unknown.
- Recently updated jobs use the parent job's update timestamp, newest first.
- PO and invoice calculations use Decimal on the server, with invoice aggregates
  joined before equipment tags to prevent multiplication.

KPI links retain applied filters and select their corresponding list. Job detail
links and job creation require their existing Jobs permissions; dashboard access
does not grant those permissions. No workflow or database schema is changed.

## Verification

`backend/tests/integration/test_management.py` compares dashboard sections, monetary
totals, month/year boundaries, status charts, materials, invoices, progress, and
recent records against a disposable PostgreSQL database. It also asserts five SQL
queries per snapshot and checks endpoint permissions and invalid filters.

`frontend/src/features/dashboard/overview.test.tsx` checks server-authoritative
totals, one aggregate request, filter submission, KPI drill-downs, pagination,
permission-aware actions, unit-separated material quantities, loading and retry.
