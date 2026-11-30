# Permissions

Permissions are seeded as the Cartesian product of these actions: `view`, `create`, `edit`, `delete`, `approve`, `export`, and these modules: `jobs`, `customers`, `invoices`, `users`, `roles`, `permissions`, `audit`, `procurement`, `stores`, `production`, `quality`, `accounts`, `dashboard`, `attachments`.

`Super Admin` is the locked system role and receives every seeded permission. Other roles are dynamic and receive only the checked permission IDs. Frontend checks control navigation and affordances; backend guards are authoritative. A user has one role. The last active Super Admin cannot be deactivated or demoted, and users cannot change their own role.
