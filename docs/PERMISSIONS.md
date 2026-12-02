# Permissions

Permissions are seeded as the Cartesian product of these actions: `view`, `create`, `edit`, `delete`, `approve`, `export`, and these modules: `jobs`, `customers`, `invoices`, `users`, `roles`, `permissions`, `audit`, `procurement`, `stores`, `production`, `quality`, `accounts`, `dashboard`, `attachments`.

`Super Admin` is the locked system role and receives every seeded permission. Other roles are dynamic and receive only the checked permission IDs. Frontend checks control navigation and affordances; backend guards are authoritative. A user has one role. The last active Super Admin cannot be deactivated or demoted, and users cannot change their own role.

Phase 2 uses `procurement.*` for suppliers and purchase orders, `stores.*` for material master and stock ledger, `production.*` for stage templates/plans/updates, `quality.*` for inspections and `quality.approve` for final clearance, and `attachments.*` for private file metadata and upload/delete actions.

## Verified catalogue and dependency rule

The database has **84 codes**: all six actions for each of these 14 modules. The extra legacy `permissions` module is retained to preserve existing assignments; the editor catalogue is authorized by `roles.view`.

| Module | Actions in the database |
|---|---|
| accounts | view, create, edit, delete, approve, export |
| attachments | view, create, edit, delete, approve, export |
| audit | view, create, edit, delete, approve, export |
| customers | view, create, edit, delete, approve, export |
| dashboard | view, create, edit, delete, approve, export |
| invoices | view, create, edit, delete, approve, export |
| jobs | view, create, edit, delete, approve, export |
| permissions | view, create, edit, delete, approve, export |
| procurement | view, create, edit, delete, approve, export |
| production | view, create, edit, delete, approve, export |
| quality | view, create, edit, delete, approve, export |
| roles | view, create, edit, delete, approve, export |
| stores | view, create, edit, delete, approve, export |
| users | view, create, edit, delete, approve, export |

Every higher action implies `view` in the same module. The API automatically includes it, the matrix ticks it, and a deferred PostgreSQL constraint rejects inconsistent direct SQL. Clearing View in the editor clears the module's higher actions. Role names are trimmed, 1–200 characters, and unique ignoring case; role assignments have a composite primary key.

The [generated route inventory](AUDIT/RBAC_ROUTES.md) is the exact endpoint-to-code mapping and lists unused catalogue codes. A catalogue checkbox does not invent an unsupported business action. Accounts exports use `accounts.export`; invoice exports use `invoices.export`; job-tag deletion uses `jobs.delete`; final clearance uses `quality.approve`.

## Delegation and account safeguards

Only a Super Admin can assign or manage Super Admin. A delegated manager can grant only permissions they currently hold, cannot edit their own role, and cannot create, edit, deactivate, delete or reset credentials for a more privileged account. A role with assigned staff cannot be deleted; the API returns the assigned count. There is no inactive-role flag or inactive-role workflow in the current schema.

Self-demotion, self-deactivation and self-deletion are blocked. Own password changes use My profile. The system role's name, system flag and existing grants are immutable; only one system role is allowed. New catalogue permissions are automatically granted to it. PostgreSQL serializes changes that could remove the last active administrator, including direct SQL deletion/demotion/deactivation and truncation.

Staff passwords are 12–128 characters. Emails are normalized and unique ignoring case. Creation requires Auth and application tables in the same Supabase database: an Auth transaction trigger creates the profile and audit event atomically. A profile failure aborts Auth creation; the service fails closed if this integration is absent. Service credentials are used only by the backend.

## Three enforcement layers and refresh

FastAPI verifies the token, loads the active profile and its current role permissions from PostgreSQL on **every request**, and commits successful mutations before returning the response. JWT permission claims are not an authority. `/auth/me` requires an active authenticated profile but no business permission, allowing a zero-permission user to see the welcome/access-restriction screen. `/health` is public.

RLS protects roles, grants, catalogue, profiles and audit history from client writes. `has_permission` is SECURITY DEFINER with a fixed search path and rejects inactive/no-subject callers. Anonymous, authenticated and custom untrusted SQL roles cannot use the server identity GUC; trusted backend connections use `postgres`, `service_role` or `dolphine_app`. Other application database usernames require an explicit reviewed trust configuration. Audit history is append-only.

React fetches `/auth/me` on focus, every 60 seconds and after a 403. Focus cancels an older pending snapshot before refetching. Repeated Supabase SIGNED_IN events for the same identity preserve query state. Deactivation clears local identity and returns to login with an explanation. Menus, routes, tabs, forms and mutation buttons use the refreshed permissions; direct API calls remain independently protected.

Nested invoices, production details, material consumption and history require their module read scopes. Document access additionally requires the parent record's read scope and, for job-linked documents, `jobs.view`. Quality and Production have minimal scoped identity endpoints so their users can work without commercial Jobs access. Exports preserve these same read boundaries.

Role, permission-set and staff changes retain actor and safe before/after values. Password reset records only reset flags, never passwords or hashes. Denied role/staff escalation attempts are written in a separate transaction so a rejected request cannot roll them back. The audit UI exposes actor, target and the diff.

See [the audit report](AUDIT/RBAC_REPORT.md), [the runbook](AUDIT/RBAC_RUNBOOK.md) and [the ten-step browser check](AUDIT/RBAC_MANUAL_TEST.md) for executed evidence and remaining coverage limits.
