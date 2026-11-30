# Dolphine

Manufacturing job management — Phase 1 foundation and administration.

## Quick start

Copy `backend/.env.example` to `backend/.env` and fill in Supabase and PostgreSQL values. Copy `frontend/.env.example` to `frontend/.env`, then run:

```powershell
docker compose -f deploy/docker-compose.yml up --build
```

Open `http://localhost:5173`. Create the first account using the command in [DEPLOYMENT](docs/DEPLOYMENT.md). For local development, run `uv sync --project backend`, `uv run --project backend alembic upgrade head`, `uv run --project backend uvicorn app.main:app --reload` and `npm install --prefix frontend; npm run dev --prefix frontend`.

The implementation includes admin jobs, procurement, stores ledger, production, quality, accounts, dashboards, exports, users, dynamic roles, audit history and permissions. See [ARCHITECTURE](docs/ARCHITECTURE.md), [API](docs/API.md), [PERMISSIONS](docs/PERMISSIONS.md), [DEPLOYMENT](docs/DEPLOYMENT.md), [USER_GUIDE](docs/USER_GUIDE.md), and [ASSUMPTIONS](docs/ASSUMPTIONS.md).

# Jaya_Rajan
