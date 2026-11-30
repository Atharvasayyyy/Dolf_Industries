# Architecture

The backend is layered as thin FastAPI routers, service functions for business rules and transactions, repositories for SQLAlchemy queries, and Pydantic response models. Every request enters through `/api/v1`, validates the Supabase bearer token, loads the profile and dynamic role permissions, and then reaches a route guarded by `require_permission(module, action)`.

Writes run in a request transaction. `set_config('app.current_user_id', uid, true)` is set in that same transaction. PostgreSQL triggers add append-only audit rows for every table mutation and maintain `updated_at`; custom service audit events describe actions such as password resets, role changes, deactivation, status changes and completion overrides. RLS read policies use `has_permission`; direct writes are revoked for Supabase client roles.

The frontend uses Supabase only for session and login. Its typed API client sends the access token to FastAPI, refreshes once after a 401, and maps the consistent `{ error: { code, message, details } }` shape into toasts and field errors. TanStack Query owns server state, and routes/menu actions are hidden with the same permission codes used by the backend. The UI remains usable on phone widths through card table fallbacks.
