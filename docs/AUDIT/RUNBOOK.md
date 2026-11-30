# Audit runbook

The local Docker daemon was unavailable, so verification used the installed PostgreSQL 18 server on port 55432 and the checked-in Python/Node toolchains.

```powershell
cd backend
$env:DATABASE_URL='postgresql+psycopg://postgres@127.0.0.1:55432/dolphine_audit'
dropdb -h 127.0.0.1 -p 55432 -U postgres --if-exists dolphine_audit
createdb -h 127.0.0.1 -p 55432 -U postgres dolphine_audit
.venv/Scripts/alembic.exe upgrade head
.venv/Scripts/alembic.exe downgrade base
.venv/Scripts/alembic.exe upgrade head
.venv/Scripts/ruff.exe check .
.venv/Scripts/mypy.exe --config-file pyproject.toml app scripts
.venv/Scripts/python.exe -m pytest -q
cd ../frontend
npm run lint
npm run typecheck
npm test -- --run
npm run build
```

Baseline results: backend 11 passed; frontend 1 passed; ruff, mypy, ESLint and TypeScript passed; npm audit reported 1 high and 2 moderate advisories. `alembic check` failed because `alembic/env.py` does not provide model metadata for autogenerate comparison. Docker-based verification was not possible because Docker Desktop was not running.
