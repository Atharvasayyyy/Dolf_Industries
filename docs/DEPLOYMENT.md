# Deployment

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
3. Run `docker compose -f deploy/docker-compose.yml up --build`. The backend runs `alembic upgrade head` before serving; the frontend is available on port 5173.
4. Create the first administrator with `docker compose -f deploy/docker-compose.yml exec backend python -m scripts.create_super_admin --email admin@example.com --password '<12+ characters>' --name 'Administrator'`.
5. For a public host, set `APP_DOMAIN`, put the production Caddy profile in front of the frontend, and persist Caddy's `data` and `config` volumes. Keep the service-role key backend-only.

The local `test` compose profile supplies disposable PostgreSQL. Supabase Auth remains external, so local login requires a configured Supabase project.

For VPS operation, create a non-root deploy user, allow only SSH/80/443 in the firewall, enable fail2ban, and keep `.env` files outside source control. Set the Supabase `job-files` bucket private. Run `backend/scripts/backup.sh` from cron with `BACKUP_DATABASE_URL` and `BACKUP_RETENTION_DAYS`; test restores with the printed `pg_restore` command. Caddy adds HSTS, CSP, frame, content-type and referrer headers. Logs are available with `docker compose logs --tail=200 backend` and JSON-file rotation is configured in Compose.
