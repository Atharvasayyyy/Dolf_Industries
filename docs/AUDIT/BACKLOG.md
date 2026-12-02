# RBAC audit backlog

- Remove unused catalogue actions only after reviewing existing custom role assignments and clients. The requirement explicitly calls for the full module/action Cartesian product, so retaining unused actions is recorded, not silently deleting them.
- Do not invent an inactive-role workflow: the current roles schema has no active flag. Staff activation is supported; nonexistent role IDs must be rejected.
- `/auth/me` must remain available to an active user with no module permissions so the UI can bootstrap and show its access restriction. It still requires real authentication and an active profile.
- Full-screen module design work from earlier requests is pre-existing and remains outside the per-finding RBAC commits.

## Prior audit backlog retained

- Management dashboards and module forms were completed in the preceding UI work; the baseline was preserved in `fec00ec` before RBAC UI changes.
- Additional stock-balance, audit-log and purchase-order export products remain outside this request; do not invent endpoints to consume unused permissions.
- Notification bell and module search exist. Further command-palette enhancements need a separate product decision.
- Real private Storage and Playwright verification are now tested. A broader axe accessibility audit and concurrency stress campaign remain separate work.
- Resolve existing npm audit advisories through a planned dependency update; this RBAC task did not apply a breaking forced upgrade.
- The Production UI requests daily update history through a GET route absent from the backend inventory. Track that workflow correction separately from RBAC; the role UI matrix does not verify every production workflow.
