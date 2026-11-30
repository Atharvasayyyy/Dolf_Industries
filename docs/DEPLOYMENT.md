# Deployment

1. Create a Supabase project and disable public sign-ups in Authentication settings.
2. Copy `backend/.env.example` to `backend/.env`; set the SQLAlchemy `DATABASE_URL`, Supabase URL, service-role key, JWT secret/JWKS settings and exact CORS origins. Copy `frontend/.env.example` to `frontend/.env` and set the public Supabase URL/key.
3. Run `docker compose -f deploy/docker-compose.yml up --build`. The backend runs `alembic upgrade head` before serving; the frontend is available on port 5173.
4. Create the first administrator with `docker compose -f deploy/docker-compose.yml exec backend python -m scripts.create_super_admin --email admin@example.com --password '<12+ characters>' --name 'Administrator'`.
5. For a public host, set `APP_DOMAIN`, put the production Caddy profile in front of the frontend, and persist Caddy's `data` and `config` volumes. Keep the service-role key backend-only.

The local `test` compose profile supplies disposable PostgreSQL. Supabase Auth remains external, so local login requires a configured Supabase project.
