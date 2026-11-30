# Deployment

1. Create a Supabase project and disable public sign-ups in Authentication settings.
2. Copy `backend/.env.example` to `backend/.env`; set the SQLAlchemy `DATABASE_URL`, Supabase URL, service-role key, JWT secret/JWKS settings and exact CORS origins. Copy `frontend/.env.example` to `frontend/.env` and set the public Supabase URL/key.
3. Run `docker compose -f deploy/docker-compose.yml up --build`. The backend runs `alembic upgrade head` before serving; the frontend is available on port 5173.
4. Create the first administrator with `docker compose -f deploy/docker-compose.yml exec backend python -m scripts.create_super_admin --email admin@example.com --password '<12+ characters>' --name 'Administrator'`.
5. For a public host, set `APP_DOMAIN`, put the production Caddy profile in front of the frontend, and persist Caddy's `data` and `config` volumes. Keep the service-role key backend-only.

The local `test` compose profile supplies disposable PostgreSQL. Supabase Auth remains external, so local login requires a configured Supabase project.

For VPS operation, create a non-root deploy user, allow only SSH/80/443 in the firewall, enable fail2ban, and keep `.env` files outside source control. Set the Supabase `job-files` bucket private. Run `backend/scripts/backup.sh` from cron with `BACKUP_DATABASE_URL` and `BACKUP_RETENTION_DAYS`; test restores with the printed `pg_restore` command. Caddy adds HSTS, CSP, frame, content-type and referrer headers. Logs are available with `docker compose logs --tail=200 backend` and JSON-file rotation is configured in Compose.
