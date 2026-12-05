# Deployment

## Production Supabase startup

From the repository root, run `backend/.venv/Scripts/python.exe backend/scripts/start_production.py` (Windows), or the equivalent backend virtual-environment Python on Linux. The launcher validates that Auth, public browser credentials and the TLS database connection belong to the same Supabase project; checks migration readiness and private document storage; and builds/starts the `dolf-production` Docker Compose services.

Use `--check` for read-only connection validation and `--build-only` to prepare images before stopping an existing development server. Ensure ports 5173 and 8000 are free before starting. The frontend is a built Caddy-served application, uses `/api/v1` through its backend proxy, and connects directly to production Supabase Auth. Its public build values come from `frontend/.env`; backend credentials come from `backend/.env`. Docker build contexts exclude environment files and development dependencies. No demo data is seeded.

For IPv4-only Docker/VPS networks, use the project's Supabase **session pooler** on port 5432 with `sslmode=require`. Obtain its exact host/user from the Supabase dashboard; do not guess the region or project username. Keep all service credentials in the backend environment. This setup exposes the application on `http://localhost:5173`; publishing externally requires the existing Caddy domain/TLS profile and your hosting configuration.

## Upgrading an existing database

1. Stop writes; take and test a custom-format `pg_dump` backup as described below. Never rely on a migration downgrade as a data backup.
2. From `backend`, record `alembic current` and `alembic heads`. Review every intervening migration; do not stamp a drifted schema to bypass upgrades.
3. Run `alembic upgrade head` using the migration login; keep failure output for constraint violations and resolve reported data explicitly before retrying.
4. Verify the queries below, then start the matching backend and check `GET /health/ready`. It returns only `{"status":"ok"}` (200) or `{"status":"migration_mismatch"}` (503). Docker uses readiness, so migration drift makes the container unhealthy. `/health` remains process liveness.
5. Test login, permission revocation, system-role protection, staff provisioning and audit writes on a restored isolated copy before opening traffic.
6. For rollback, stop writes, roll back the application image and use the tested backup restore (`pg_restore --clean --if-exists --dbname "$RESTORE_DATABASE_URL" before-cr2a.dump`). A schema-only rollback may use `alembic downgrade <recorded-revision>` after reviewing data effects; 0013 rollback restores the insecure former ACLs and must happen behind blocked REST access. Verify readiness against the rolled-back code before restarting traffic.

```sql
SELECT version_num FROM public.alembic_version;
SELECT conrelid::regclass,conname,pg_get_constraintdef(oid)
FROM pg_constraint WHERE connamespace='public'::regnamespace;
SELECT tgrelid::regclass,tgname,tgenabled FROM pg_trigger
WHERE NOT tgisinternal AND tgrelid IN ('public.roles'::regclass,
  'public.role_permissions'::regclass,'public.profiles'::regclass,'public.audit_logs'::regclass);
SELECT to_regprocedure('public.provision_staff_profile()'),
  to_regprocedure('public.protect_system_role()'),
  to_regprocedure('public.protect_system_grants()'),to_regprocedure('public.protect_last_admin()');
SELECT tgname,tgenabled FROM pg_trigger WHERE tgname IN ('provision_staff_profile','remove_staff_profile');
```

## Apply to the deployed database (CR2A-1; operator checklist)

Implementation and tests use only disposable local PostgreSQL/Supabase. No deployed database was accessed.

1. Back up using `pg_dump --format=custom --file=before-cr2a.dump "$BACKUP_DATABASE_URL"` and verify a restore in an isolated database.
2. Record `alembic current`, deploy the reviewed code, and run `alembic upgrade head` with the application migration owner. Migration 0013 changes ACLs, view options and future-object defaults; it changes no business records. It retains original ACL commands in the private `cr2a_security` schema for rollback.
3. Run `backend/tests/integration/test_rest_boundary.py` against the isolated restored database; run the catalog verification SQL below on the deployment. Check **every** public relation and function, not just stock balances.
4. Verify the backend database login retains its table/sequence/function rights. Only PUBLIC/anon/authenticated grants are changed. Authenticated SELECT grants remain, but the restrictive `cr2a_backend_only` RLS policy returns no business rows, even for a valid administrator token; FastAPI is the only data gate. No direct writes are allowed. Only `current_app_user()` and `has_permission(text,text)` are callable by authenticated clients because the existing SELECT policies reference them. Anonymous has no function exceptions. The trusted backend owner/service login bypasses RLS and remains unaffected.
5. Defaults cover the migration owner and creator roles it can administer. Supabase-managed roles such as `supabase_admin` may require the provider's privileged operator to remove their schema/global defaults separately. Future application objects must be created by the tested migration owner, explicitly grant authenticated SELECT only when RLS is configured, and pass the CI catalog checks. Do not create application objects with managed-owner defaults.
6. Review access logs for confirmed exposure. Rotate nothing unless exposure is confirmed in logs; database ACL correction itself requires no credential rotation.
7. If rollback is required, stop application traffic, restore the tested backup or run `alembic downgrade 0012`. The latter restores captured prior ACLs and view options, including the previous exposure: keep REST inaccessible during rollback and reapply the correction before restoring access.

```sql
SELECT c.relname,c.relkind,c.reloptions,
  has_table_privilege('anon',c.oid,'SELECT') AS anon_select,
  has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') AS authenticated_write
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m');
SELECT p.oid::regprocedure,has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public';
SELECT pg_get_userbyid(defaclrole),defaclnamespace::regnamespace,defaclobjtype,defaclacl
FROM pg_default_acl;
```

1. Create a Supabase project and disable public sign-ups in Authentication settings.
2. Copy `backend/.env.example` to `backend/.env`; set the SQLAlchemy `DATABASE_URL`, Supabase URL, service-role key, JWT secret/JWKS settings and exact CORS origins. Copy `frontend/.env.example` to `frontend/.env` and set the public Supabase URL/key.
3. Run `docker compose --project-name dolf-production --env-file frontend/.env -f deploy/docker-compose.yml up --build`. The backend runs `alembic upgrade head` before serving; the frontend is available on port 5173.
4. Create the first administrator with `docker compose --project-name dolf-production --env-file frontend/.env -f deploy/docker-compose.yml exec backend python -m scripts.create_super_admin --email admin@example.com --password '<12+ characters>' --name 'Administrator'`.
5. For a public host, set `APP_DOMAIN`, put the production Caddy profile in front of the frontend, and persist Caddy's `data` and `config` volumes. Keep the service-role key backend-only.

The local `test` compose profile supplies disposable PostgreSQL. Supabase Auth remains external, so local login requires a configured Supabase project.

For VPS operation, create a non-root deploy user, allow only SSH/80/443 in the firewall, enable fail2ban, and keep `.env` files outside source control. Set the Supabase `job-files` bucket private. Run `backend/scripts/backup.sh` from cron with `BACKUP_DATABASE_URL` and `BACKUP_RETENTION_DAYS`; test restores with the printed `pg_restore` command. Caddy adds HSTS, CSP, frame, content-type and referrer headers. Logs are available with `docker compose logs --tail=200 backend` and JSON-file rotation is configured in Compose.

## CR2A migration acceptance (local only)

Code head is `0016`. No deployed connection was used or migration applied by this task. Before deploying, coordinate the API and frontend release: business list responses now use Page objects, and the backend expects `jobs.completed_at`.

| Migration | Change | Business rows modified in local upgrade | Acceptance fixture |
| --- | --- | --- | --- |
| 0013 | 22 public tables / 1 view / 12 functions: REST ACLs, restrictive policies, invoker view, future defaults; 372 private rollback-command rows captured in the discovery DB | 0 | Empty schema, demo data and authenticated/anonymous REST checks; downgrade restores prior ACLs, so REST must remain blocked during rollback |
| 0014 | Plan duration/date constraints | 0 | Fractional pre-existing duration aborts with plan UUID; revision remains 0013 and data preserved |
| 0015 | CI GRN/PO/supplier indexes; required trimmed inward GRN | 0 | Duplicate supplier case variants abort with both UUIDs; revision remains 0014 and both rows preserved; explicit correction then upgrades |
| 0016 | `jobs.completed_at`, audited-transition backfill | 0 backfilled / 0 unknown in both original isolated DB upgrades | Dedicated fixture: 1 row backfilled from latest of 2 transition records; 1 unknown completion reported and kept NULL; both jobs preserved through downgrade/re-upgrade |

`test_seed_demo.py` builds an empty database, runs the real seed twice (2 customers, 3 jobs, 3 tags, 1 material, 1 supplier, 1 PO, 6 roles including system administrator), downgrades to 0012 and upgrades to head without losing jobs. `test_cr2a_migrations.py` exercises the dirty-data preflight and completion cases. New migrations never silently repair incompatible data. Correct reported records through an authorized maintenance workflow before retrying.

For full local verification with real Auth and private Storage, use the commands in [CR2A report](CHANGES/CR2A_REPORT.md). The existing `tests/audit/run_all.py` now enforces coverage >=95.68% as well as lint, strict types, frontend checks, build and real browser flows. Its database guard only accepts local port 15422. Keep deployment environment files out of this test process.

Additional REST verification (all returned privilege booleans must be false; every business base table must retain its restrictive policy):

```sql
SELECT c.relname,
  has_sequence_privilege('anon',c.oid,'USAGE,SELECT,UPDATE') AS anon_sequence_access,
  has_sequence_privilege('authenticated',c.oid,'USAGE,SELECT,UPDATE') AS authenticated_sequence_access
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind='S';
SELECT tablename,policyname,permissive,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname='public' AND policyname='cr2a_backend_only'
ORDER BY tablename;
```
