# RBAC audit backlog

- Remove unused catalogue actions only after reviewing existing custom role assignments and clients. The requirement explicitly calls for the full module/action Cartesian product, so retaining unused actions is recorded, not silently deleting them.
- Do not invent an inactive-role workflow: the current roles schema has no active flag. Staff activation is supported; nonexistent role IDs must be rejected.
- `/auth/me` must remain available to an active user with no module permissions so the UI can bootstrap and show its access restriction. It still requires real authentication and an active profile.
- Full-screen module design work from earlier requests is pre-existing and remains outside the per-finding RBAC commits.
