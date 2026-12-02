# RBAC UI verification matrix

The real-browser test `R3 role UI matrix` records observed menus, job tabs, controls and forbidden-route outcomes in [ui-matrix.json](e2e-rbac/ui-matrix.json). Screenshots are in the same directory. Each account is created through the real API, signs in through real Supabase Auth, and uses its assigned permissions. Runtime page errors are asserted absent; the core R4 contexts also reject unexpected console errors. Expected authentication/permission HTTP errors are distinguished from application errors.

| Role / configured scope | Observed navigation | Job detail tabs | Action/access result |
|---|---|---|---|
| Super Admin | All 14 workspace and administration items | Overview, Tags, Commercial, Invoices, Documents, History | Job edit/dispatch; role matrix and staff create/edit/reset; locked system role and self/last-admin controls protected |
| Accounts-only: jobs.view, invoices.view, accounts.view/export | Jobs, Invoices, Accounts, Exports | Overview, Tags, Commercial, Invoices | Financial export; no job create/edit, Documents or History; direct Stores URL is 403 |
| Stores-only: stores.view/create/edit | Stores | None: direct Job URL is 403 | Inward/issue entry controls; no audit access; direct Quality URL is 403. Job selection requires separately granted Jobs read access |
| Production-only: production.view/create/edit | Production | None: direct Job URL is 403 | Production board works through its scoped identity endpoint; plan/stage changes require edit and daily updates require create; stock/inspection sections require their own read permissions; direct Stores URL is 403 |
| Quality-only: quality.view/create/approve | Quality | None: direct Job URL is 403 | Inspection data loads through the Quality endpoint; creation and approval are separate grants; direct Production URL is 403 |
| Roles-manager: roles.view/edit, users.view/create/edit | Users, Roles & permissions | None: direct Job URL is 403 | Own role is read-only; unheld grants disabled; Super Admin absent from assignable roles; direct Audit URL is 403 |
| No permissions | No business navigation | None: direct Job URL is 403 | Authenticated home explains that access must be assigned; forbidden routes render 403 without protected content |

The R4 Stores Manager configuration additionally grants jobs.view and attachments.view/create; it records real inward/outward transactions, then loses Stores access immediately when reassigned to Accounts. This is separate from the deliberately Stores-only matrix account.

R4.2 proves live permission grant/revoke in the same browser session. R4.4 proves role reassignment. R4.5 proves deactivation returns to login with an explanation. Refresh uses focus, a 60-second interval and 403 invalidation; an older pending snapshot is cancelled before refetch. A repeated SIGNED_IN event for the same identity preserves the open workspace. The cached-label regression test proves removed Jobs read access clears loaded labels while Stores remains open.

Hiding controls is supplemented by API tests: all 90 business operations reject anonymous and permissionless access; every higher-action route rejects matching-view-only callers; all 90 have successful real-data requests with their required grant set and documented parent scopes. R4 also directly checks Stores, invoices, job editing and audit denials using real staff tokens.

Historical Phase A observations remain in `RBAC_PHASE_A_UI.txt` and the main report. They are not the final result.
