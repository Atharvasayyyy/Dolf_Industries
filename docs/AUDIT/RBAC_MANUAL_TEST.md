# Ten-minute manual verification

Use the disposable local audit environment and two private browser windows. Never use shared production accounts.

1. Sign in as the bootstrap Super Admin; open Roles & permissions and choose Create role.
2. Name it Accounts; tick jobs.view, invoices.view, accounts.view and accounts.export; save and reopen it to confirm the exact selection.
3. Open Users, create accounts1 with a unique email, a password of at least 12 characters and Accounts; sign in as that staff member in the second window.
4. Confirm only Jobs, Invoices, Accounts and Exports appear; visit `/stores` directly and confirm a 403; Jobs must have no Create job action.
5. In the admin window add jobs.create to Accounts; focus the staff window and confirm Create job appears without signing in again.
6. Remove invoices.view; focus the staff window, confirm Invoices disappears and direct `/invoices` shows 403.
7. Deactivate accounts1; focus its window and confirm login opens with an inactive-account explanation. Reactivate and sign in again.
8. Reset accounts1's password; sign out and confirm the old password fails and the new password works.
9. Sign in with a delegated Role Manager; confirm unheld permissions are disabled, Super Admin cannot be assigned, and its own role is read-only. The last active Super Admin's role/status controls must also be disabled.
10. Open Audit log as Super Admin; use View change to inspect actor, target, Before and After for the role, staff, reset and denied API actions. Password material must never appear.
