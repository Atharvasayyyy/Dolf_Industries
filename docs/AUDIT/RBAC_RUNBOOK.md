# RBAC audit runbook

All commands below use an isolated local Supabase project. Never point these tests at the shared demo or production project. Generated keys and staff passwords must not be printed or committed.

## Verified baseline (before RBAC changes)

- `cd frontend; npm.cmd test`: **55 passed**, 13 files.
- Isolated vanilla PostgreSQL on 127.0.0.1:15432, existing migrations, `cd backend; .venv/Scripts/python.exe -m pytest -q`: **32 passed, 1 skipped**. The skip requires an additional storage condition; it is not an RBAC pass.
- Phase A regressions on isolated Supabase PostgreSQL: `python tests/audit/rbac_runtime.py .venv/Scripts/python.exe -m pytest tests/audit/test_rbac_security.py -q --tb=short`: **13 failed, 5 passed**, including the invoice-export leak. Exact output: `RBAC_PHASE_A_TESTS.txt`.

## Local services

1. Start Docker Desktop.
2. From the repository root: `supabase.cmd start --workdir docs/AUDIT/local-supabase --exclude realtime,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`. Capture its output privately: CLI status contains local keys. Storage must be enabled for the final checks.
3. `cd backend`
4. `.venv/Scripts/python.exe tests/audit/rbac_runtime.py check` checks the local DB host/port and withholds credentials.
5. `.venv/Scripts/python.exe tests/audit/rbac_runtime.py .venv/Scripts/python.exe -m alembic upgrade head`
6. `.venv/Scripts/python.exe -m tests.audit.rbac_snapshot` generates the live catalog and route evidence.

The project is `dolf-rbac-audit-20261202`; Auth/API is 15421, PostgreSQL is 15422. The wrapper rejects any different database port and passes generated keys only in the child process environment. The shared frontend (5173), backend (8000), tunnel and remote Auth accounts are not test targets.

## Re-run checks

Backend: `.venv/Scripts/python.exe tests/audit/rbac_runtime.py .venv/Scripts/python.exe -m pytest -q`

Frontend: `cd ../frontend; npm.cmd test; npm.cmd run build`

## Complete final verification command

From the repository root, with Docker Desktop running, Python dependencies installed in `backend/.venv`, `npm ci` completed in `frontend`, Supabase CLI **2.120.0** installed, and `cd frontend; npx.cmd playwright install chromium` completed:

```powershell
backend\.venv\Scripts\python.exe backend/tests/audit/run_all.py
```

On Linux/CI, use `python backend/tests/audit/run_all.py` after installing the same backend and frontend dependencies and `npx playwright install --with-deps chromium`.

The runner starts the isolated Supabase stack, migrates it, invokes the real Super Admin bootstrap, configures private Storage, runs lint/type checks and all backend tests, regenerates live schema/routes, runs all frontend tests and its build, scans the bundle for the service credential, and executes Playwright. It stops only its temporary API (18000) and frontend (15173) when browser checks finish. Local Supabase data is retained so reruns work; no shared service or remote database is modified.

The bootstrap password lives only in the user's temporary directory (`dolf-rbac-audit-admin.json`), never in source, logs, browser artifacts or shell arguments. Browser staff use generated passwords. CLI keys are captured in process memory and supplied through environment variables. Do not print `supabase status` or the private credential file.

Browser-only rerun: `backend\.venv\Scripts\python.exe backend/tests/audit/run_browser.py`. This requires the migrated local Supabase instance. The nine R4 scenarios and the seven-role R3 matrix run serially without retries. Screenshots and `ui-matrix.json` are in `docs/AUDIT/e2e-rbac/`. The audit trace is captured privately and sanitized before writing the public artifact: network recordings are removed and token/password-shaped fields are redacted.

The route tests cover anonymous, permissionless, matching-view-only for higher actions, and positive requests with the required grant set. Permission dependencies imply View; document routes additionally require the linked record's read scope, and archive/restore require its edit scope. The positive matrix uses real Auth users, committed synthetic business records, a real private upload and signed-URL byte verification; it records each operation in `evidence/positive-route-matrix.json`.

Test fixture corrections preserve the intended assertions: expected conflicts run inside request savepoints, UI tests grant the read modules whose data they assert, and the document RLS test queries its own synthetic attachment rather than assuming an empty database. The existing Storage smoke test accepts only the two explicitly isolated database ports (15422 and 15432); the final runner enables it, so it is not skipped.

See `RBAC_MANUAL_TEST.md` for the ten-step human check. CI has a separate `rbac` job that runs this same command against a clean local Supabase database and uploads sanitized browser artifacts.

## Clean rebuild and manual browser access

The final recorded run followed `supabase.cmd db reset --local --workdir docs/AUDIT/local-supabase` after validating the disposable DB host/port. That command erases only this named local test project's synthetic records; never use remote reset flags or a different project. Then run the complete verification command above. Its bootstrap creates a fresh private password after reset.

For the ten-step human check, start two terminals in `backend` after the test runner finishes:

```powershell
.venv\Scripts\python.exe tests/audit/rbac_runtime.py .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 18000
```

```powershell
$env:VITE_DEV_API_TARGET='http://127.0.0.1:18000'
.venv\Scripts\python.exe tests/audit/rbac_runtime.py node ../frontend/node_modules/vite/bin/vite.js ../frontend --host 127.0.0.1 --port 15173 --strictPort
```

Open http://127.0.0.1:15173. Read the bootstrap credential file locally for sign-in; do not paste its contents into logs or shared artifacts. The wrapper supplies the local Auth environment without printing keys. Stop these two terminals when finished.
