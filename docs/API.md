# API overview

Base URL: `/api/v1`. All protected endpoints require `Authorization: Bearer <Supabase access token>`.

The implementation exposes `GET /auth/me`, role and permission management, user management and password reset; customer CRUD; job list/detail/create/update/status/dispatch; job tag CRUD; global and job-scoped invoice CRUD; filterable audit logs and job history; and `GET /dashboards/admin-overview`.

List endpoints accept `page`, `page_size` (1–100), `sort=field:asc|desc`, `q`, plus aggregate-specific filters. Responses use `{ items, total, page, page_size }`. Errors use `{ error: { code, message, details } }`.
