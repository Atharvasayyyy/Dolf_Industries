# Live OpenAPI route permission inventory

| Method | Path | Authentication | Required permission(s) |
|---|---|---|---|
| GET | `/api/v1/accounts/invoices` | current_user | accounts.view |
| GET | `/api/v1/accounts/jobs` | current_user | accounts.view |
| GET | `/api/v1/accounts/summary` | current_user | accounts.view |
| GET | `/api/v1/attachments` | current_user | attachments.view |
| GET | `/api/v1/attachments/contexts` | current_user | attachments.view |
| POST | `/api/v1/attachments/request` | current_user | attachments.create |
| DELETE | `/api/v1/attachments/{uid}` | current_user | attachments.delete |
| GET | `/api/v1/attachments/{uid}` | current_user | attachments.view |
| PUT | `/api/v1/attachments/{uid}/content` | current_user | attachments.create |
| GET | `/api/v1/attachments/{uid}/download` | current_user | attachments.view |
| POST | `/api/v1/attachments/{uid}/restore` | current_user | attachments.delete |
| GET | `/api/v1/audit-logs` | current_user | audit.view |
| GET | `/api/v1/auth/me` | current_user | own active session |
| GET | `/api/v1/customers` | current_user | customers.view |
| POST | `/api/v1/customers` | current_user | customers.create |
| DELETE | `/api/v1/customers/{uid}` | current_user | customers.delete |
| GET | `/api/v1/customers/{uid}` | current_user | customers.view |
| PUT | `/api/v1/customers/{uid}` | current_user | customers.edit |
| GET | `/api/v1/dashboards/admin-overview` | current_user | dashboard.view, jobs.view |
| GET | `/api/v1/dashboards/management` | current_user | dashboard.view |
| GET | `/api/v1/dashboards/production` | current_user | dashboard.view |
| GET | `/api/v1/exports/accounts` | current_user | accounts.export |
| GET | `/api/v1/exports/invoices` | current_user | invoices.export |
| GET | `/api/v1/exports/jobs` | current_user | jobs.export |
| GET | `/api/v1/exports/stock-transactions` | current_user | stores.export |
| GET | `/api/v1/invoices` | current_user | invoices.view |
| GET | `/api/v1/jobs` | current_user | jobs.view |
| POST | `/api/v1/jobs` | current_user | jobs.create |
| GET | `/api/v1/jobs/{job_id}/invoices` | current_user | invoices.view |
| POST | `/api/v1/jobs/{job_id}/invoices` | current_user | invoices.create |
| DELETE | `/api/v1/jobs/{job_id}/invoices/{uid}` | current_user | invoices.delete |
| GET | `/api/v1/jobs/{job_id}/invoices/{uid}` | current_user | invoices.view |
| PUT | `/api/v1/jobs/{job_id}/invoices/{uid}` | current_user | invoices.edit |
| GET | `/api/v1/jobs/{job_id}/materials` | current_user | stores.view |
| GET | `/api/v1/jobs/{uid}` | current_user | jobs.view |
| PUT | `/api/v1/jobs/{uid}` | current_user | jobs.edit |
| POST | `/api/v1/jobs/{uid}/dispatch` | current_user | jobs.edit |
| GET | `/api/v1/jobs/{uid}/history` | current_user | jobs.view, audit.view |
| POST | `/api/v1/jobs/{uid}/status` | current_user | jobs.edit |
| GET | `/api/v1/jobs/{uid}/tags` | current_user | jobs.view |
| POST | `/api/v1/jobs/{uid}/tags` | current_user | jobs.edit |
| DELETE | `/api/v1/jobs/{uid}/tags/{tag_id}` | current_user | jobs.delete |
| PUT | `/api/v1/jobs/{uid}/tags/{tag_id}` | current_user | jobs.edit |
| GET | `/api/v1/materials` | current_user | stores.view |
| POST | `/api/v1/materials` | current_user | stores.create |
| PUT | `/api/v1/materials/{uid}` | current_user | stores.edit |
| GET | `/api/v1/notifications` | current_user | dashboard.view |
| GET | `/api/v1/permissions` | current_user | roles.view |
| GET | `/api/v1/production/jobs` | current_user | production.view |
| GET | `/api/v1/production/jobs/{job_id}/tags` | current_user | production.view |
| GET | `/api/v1/production/stages` | current_user | production.view |
| POST | `/api/v1/production/stages` | current_user | production.create |
| PUT | `/api/v1/production/stages/{uid}` | current_user | production.edit |
| GET | `/api/v1/production/tags/{tag_id}/plan` | current_user | production.view |
| PUT | `/api/v1/production/tags/{tag_id}/plan` | current_user | production.edit |
| GET | `/api/v1/production/tags/{tag_id}/stages` | current_user | production.view |
| PUT | `/api/v1/production/tags/{tag_id}/stages/{stage_id}` | current_user | production.edit |
| POST | `/api/v1/production/tags/{tag_id}/updates` | current_user | production.create |
| GET | `/api/v1/purchase-orders` | current_user | procurement.view |
| POST | `/api/v1/purchase-orders` | current_user | procurement.create |
| GET | `/api/v1/purchase-orders/{uid}` | current_user | procurement.view |
| PUT | `/api/v1/purchase-orders/{uid}` | current_user | procurement.edit |
| GET | `/api/v1/quality/jobs` | current_user | quality.view |
| GET | `/api/v1/quality/tags/{tag_id}/clearance` | current_user | quality.view |
| POST | `/api/v1/quality/tags/{tag_id}/clearance` | current_user | quality.approve |
| GET | `/api/v1/quality/tags/{tag_id}/inspections` | current_user | quality.view |
| POST | `/api/v1/quality/tags/{tag_id}/inspections` | current_user | quality.create |
| PUT | `/api/v1/quality/tags/{tag_id}/inspections/{uid}` | current_user | quality.edit |
| GET | `/api/v1/roles` | current_user | roles.view |
| POST | `/api/v1/roles` | current_user | roles.create |
| DELETE | `/api/v1/roles/{uid}` | current_user | roles.delete |
| GET | `/api/v1/roles/{uid}` | current_user | roles.view |
| PUT | `/api/v1/roles/{uid}` | current_user | roles.edit |
| GET | `/api/v1/search` | current_user | jobs.view |
| POST | `/api/v1/stores/adjustments` | current_user | stores.create |
| POST | `/api/v1/stores/inward` | current_user | stores.create |
| POST | `/api/v1/stores/outward` | current_user | stores.create |
| GET | `/api/v1/stores/stock` | current_user | stores.view |
| GET | `/api/v1/stores/transactions` | current_user | stores.view |
| GET | `/api/v1/suppliers` | current_user | procurement.view |
| POST | `/api/v1/suppliers` | current_user | procurement.create |
| PUT | `/api/v1/suppliers/{uid}` | current_user | procurement.edit |
| GET | `/api/v1/users` | current_user | users.view |
| POST | `/api/v1/users` | current_user | users.create |
| GET | `/api/v1/users/assignable-roles` | current_user | users.view |
| GET | `/api/v1/users/role-options` | current_user | users.view |
| DELETE | `/api/v1/users/{uid}` | current_user | users.delete |
| GET | `/api/v1/users/{uid}` | current_user | users.view |
| PUT | `/api/v1/users/{uid}` | current_user | users.edit |
| POST | `/api/v1/users/{uid}/reset-password` | current_user | users.edit |
| GET | `/health` | public | none |

## Catalogue (queried from PostgreSQL)

- **accounts**: approve, create, delete, edit, export, view
- **attachments**: approve, create, delete, edit, export, view
- **audit**: approve, create, delete, edit, export, view
- **customers**: approve, create, delete, edit, export, view
- **dashboard**: approve, create, delete, edit, export, view
- **invoices**: approve, create, delete, edit, export, view
- **jobs**: approve, create, delete, edit, export, view
- **permissions**: approve, create, delete, edit, export, view
- **procurement**: approve, create, delete, edit, export, view
- **production**: approve, create, delete, edit, export, view
- **quality**: approve, create, delete, edit, export, view
- **roles**: approve, create, delete, edit, export, view
- **stores**: approve, create, delete, edit, export, view
- **users**: approve, create, delete, edit, export, view

## Missing route permission codes

None.

## Catalogue codes without a route dependency

accounts.approve, accounts.create, accounts.delete, accounts.edit, attachments.approve, attachments.edit, attachments.export, audit.approve, audit.create, audit.delete, audit.edit, audit.export, customers.approve, customers.export, dashboard.approve, dashboard.create, dashboard.delete, dashboard.edit, dashboard.export, invoices.approve, jobs.approve, permissions.approve, permissions.create, permissions.delete, permissions.edit, permissions.export, permissions.view, procurement.approve, procurement.delete, procurement.export, production.approve, production.delete, production.export, quality.delete, quality.export, roles.approve, roles.export, stores.approve, stores.delete, users.approve, users.export

## Record-dependent document gates

Attachment routes also check the linked record's module read permission and jobs.view for job-linked documents. Archive and restore additionally require the parent module's edit permission. These gates depend on the attachment entity type and are exercised in positive-route-matrix.json; they are additional to the static dependencies above.
