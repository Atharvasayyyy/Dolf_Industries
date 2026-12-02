# RBAC UI matrix

Phase A evidence is component/source inspection plus `RBAC_PHASE_A_UI.txt`; **no browser scenario is claimed as executed**. This matrix will be updated with actual tests after the corrections.

| Role | Expected menus | Expected job detail/actions | Direct forbidden URL | Phase A observation |
|---|---|---|---|---|
| Super Admin | All modules | All configured actions, role matrix and staff controls | Allowed | Role/staff controls absent; two failing RTL tests |
| Accounts-only | Jobs, Invoices, Accounts, Exports when permitted | Read-only jobs; no create/edit; invoice sections only with invoices.view | 403 | Route guard exists; job detail tabs/buttons need review |
| Stores-only | Stores, plus explicitly granted Jobs/Attachments | No edit job; inward/outward require stores.create | 403 | Page buttons not consistently gated |
| Production-only | Production, plus explicitly granted Jobs | Plans/stages/updates gated per action | 403 | Page buttons not consistently gated |
| Quality-only | Quality, plus explicitly granted Jobs | Inspection create separate from quality.approve | 403 | Clearance button lacks a frontend approve check |
| Roles-manager | Roles and Users per configured view grants | Cannot edit own role, grant unheld permissions or touch Super Admin | 403 | Backend escalation tests fail |
| No permissions | Profile/home access restriction only | No business records or mutation controls | 403 | Auth bootstrap must remain available; navigation tests cover hiding |

Live refresh currently uses `/auth/me` with a 60-second React Query interval and default focus refetch. There is no explicit invalidation on a 403 response, and SessionGate does not send inactive users back to login with an explanation.
