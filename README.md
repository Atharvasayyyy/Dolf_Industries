# Dolphine

Manufacturing job management — Phase 1 foundation and administration.

## Quick start

Configure `backend/.env` and `frontend/.env` for the same production Supabase project. Use the project's session pooler with `sslmode=require` for Docker. With Docker running and backend dependencies installed, start the production build from the repository root:

```powershell
.\backend\.venv\Scripts\python.exe backend/scripts/start_production.py
```

Open `http://localhost:5173` and sign in with an existing production account. The launcher checks database migrations, Auth, private storage and matching project configuration before building and starting the frontend/backend containers. It does not seed demo data. Use `--check` for read-only connection verification. Linux uses `backend/.venv/bin/python` instead. Install backend dependencies with `uv sync --project backend` if needed.

For a new empty project, create its first account using [DEPLOYMENT](docs/DEPLOYMENT.md). Development and flow tests must use an explicitly isolated test environment; the default production startup never substitutes local audit credentials or databases.

The implementation includes admin jobs, procurement, stores ledger, production, quality, accounts, dashboards, exports, users, dynamic roles, audit history and permissions. See [ARCHITECTURE](docs/ARCHITECTURE.md), [API](docs/API.md), [PERMISSIONS](docs/PERMISSIONS.md), [DEPLOYMENT](docs/DEPLOYMENT.md), [USER_GUIDE](docs/USER_GUIDE.md), and [ASSUMPTIONS](docs/ASSUMPTIONS.md).

# Jaya_Rajan
