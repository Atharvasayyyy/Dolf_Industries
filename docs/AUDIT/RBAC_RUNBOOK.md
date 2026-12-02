# RBAC audit runbook

All commands below use an isolated local Supabase project. Never point these tests at the shared demo or production project. Generated keys and staff passwords must not be printed or committed.

## Verified baseline (before RBAC changes)

- `cd frontend; npm.cmd test`: **55 passed**, 13 files.
- Isolated vanilla PostgreSQL on 127.0.0.1:15432, existing migrations, `cd backend; .venv/Scripts/python.exe -m pytest -q`: **32 passed, 1 skipped**. The skip requires an additional storage condition; it is not an RBAC pass.
- Phase A regressions on isolated Supabase PostgreSQL: `python tests/audit/rbac_runtime.py .venv/Scripts/python.exe -m pytest tests/audit/test_rbac_security.py -q --tb=short`: **12 failed, 5 passed**. Exact output: `RBAC_PHASE_A_TESTS.txt`.

## Local services

1. Start Docker Desktop.
2. From the repository root: `supabase.cmd start --workdir docs/AUDIT/local-supabase --exclude realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`. Capture its output privately: CLI status contains local keys.
3. `cd backend`
4. `.venv/Scripts/python.exe tests/audit/rbac_runtime.py check` checks the local DB host/port and withholds credentials.
5. `.venv/Scripts/python.exe tests/audit/rbac_runtime.py .venv/Scripts/python.exe -m alembic upgrade head`
6. `.venv/Scripts/python.exe -m tests.audit.rbac_snapshot` generates the live catalog and route evidence.

The project is `dolf-rbac-audit-20261202`; Auth/API is 15421, PostgreSQL is 15422. The wrapper rejects any different database port and passes generated keys only in the child process environment. The shared frontend (5173), backend (8000), tunnel and remote Auth accounts are not test targets.

## Re-run checks

Backend: `.venv/Scripts/python.exe tests/audit/rbac_runtime.py .venv/Scripts/python.exe -m pytest -q`

Frontend: `cd ../frontend; npm.cmd test; npm.cmd run build`

Real Auth and browser commands will be recorded here when implemented and executed. No E2E scenario is a pass until its recorded run passes.
