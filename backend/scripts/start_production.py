"""Validate the configured Supabase project and run the built app with Docker.

Run from the repository root with backend/.venv/Scripts/python.exe
backend/scripts/start_production.py. Add --check to validate without starting.
"""

import argparse
import base64
import json
import os
import shutil
import subprocess
from pathlib import Path
from urllib.parse import urlparse

import httpx
from alembic.config import Config
from alembic.script import ScriptDirectory
from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[2]


def validate_settings(backend: dict[str, str], frontend: dict[str, str]) -> str:
    """Reject cross-project, local-preview and privileged-browser configuration."""
    auth = urlparse(backend.get("SUPABASE_URL", ""))
    browser = urlparse(frontend.get("VITE_SUPABASE_URL", ""))
    if (auth.scheme != "https" or auth.hostname != browser.hostname
            or browser.scheme != "https" or not auth.hostname
            or not auth.hostname.endswith(".supabase.co")):
        raise ValueError("Backend and frontend must use the same HTTPS Supabase project.")
    if frontend.get("VITE_SUPABASE_PROXY_PATH"):
        raise ValueError("Remove the local Supabase preview proxy from production configuration.")
    if frontend.get("VITE_API_URL", "/api/v1") != "/api/v1":
        raise ValueError("Production frontend API requests must use the same-origin /api/v1 proxy.")
    key = frontend.get("VITE_SUPABASE_ANON_KEY", "")
    if not key or key == backend.get("SUPABASE_SERVICE_ROLE_KEY") or key.startswith("sb_secret_"):
        raise ValueError("Frontend needs a public Supabase key, never the service credential.")
    project = auth.hostname.split(".")[0]
    if key.count(".") == 2:
        claims = json.loads(base64.urlsafe_b64decode(key.split(".")[1] + "==="))
        if claims.get("role") != "anon" or claims.get("ref") != project:
            raise ValueError("Frontend public key must belong to the configured project and anon role.")
    elif not key.startswith("sb_publishable_"):
        raise ValueError("Frontend Supabase public key is invalid.")
    db = make_url(backend.get("DATABASE_URL", ""))
    direct = db.host == f"db.{project}.supabase.co"
    pooler = (db.host or "").endswith(".pooler.supabase.com") and db.username == f"postgres.{project}"
    if not (direct or pooler) or db.query.get("sslmode") != "require":
        raise ValueError("Database must use the same Supabase project with sslmode=require.")
    if not backend.get("SUPABASE_SERVICE_ROLE_KEY"):
        raise ValueError("Backend Supabase service credential is missing.")
    return project


def check_connections(backend: dict[str, str], frontend: dict[str, str]) -> None:
    engine = create_engine(backend["DATABASE_URL"], connect_args={"connect_timeout": 15},
                           hide_parameters=True)
    config = Config(str(ROOT / "backend/alembic.ini"))
    config.set_main_option("script_location", str(ROOT / "backend/alembic"))
    expected = set(ScriptDirectory.from_config(config).get_heads())
    try:
        with engine.connect() as connection:
            connection.execute(text("SET TRANSACTION READ ONLY"))
            actual = set(connection.scalars(text("SELECT version_num FROM public.alembic_version")))
            if actual != expected:
                raise ValueError("Database migration revision does not match this application.")
            connection.execute(text("SELECT id FROM public.profiles LIMIT 1"))
    finally:
        engine.dispose()
    headers = {"apikey": backend["SUPABASE_SERVICE_ROLE_KEY"],
               "Authorization": "Bearer " + backend["SUPABASE_SERVICE_ROLE_KEY"]}
    with httpx.Client(timeout=25, headers=headers) as client:
        base = backend["SUPABASE_URL"].rstrip("/")
        if client.get(base + "/auth/v1/health").status_code != 200:
            raise ValueError("Production Supabase Auth is unavailable.")
        bucket = client.get(base + "/storage/v1/bucket/" + backend.get("STORAGE_BUCKET", "job-files"))
        if bucket.status_code != 200 or bucket.json().get("public") is not False:
            raise ValueError("The configured document bucket must exist and be private.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--build-only", action="store_true")
    args = parser.parse_args()
    backend = {key: value for key, value in dotenv_values(ROOT / "backend/.env").items()
               if value is not None}
    frontend = {key: value for key, value in dotenv_values(ROOT / "frontend/.env").items()
                if value is not None}
    try:
        project = validate_settings(backend, frontend)
        check_connections(backend, frontend)
        print(f"Production Supabase {project}: database, migrations, Auth and private storage verified.", flush=True)
        if args.check:
            return 0
        # Public build configuration is explicit; local preview overrides cannot leak in.
        environment = dict(os.environ)
        for name in list(environment):
            if name.startswith("VITE_") or name == "DOLF_SHARE_HOST":
                environment.pop(name)
        environment.update({name: value for name, value in frontend.items()
                            if name in {"VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"} and value})
        operation = ["build", "backend", "frontend"] if args.build_only else [
            "up", "--detach", "--build", "backend", "frontend",
        ]
        return subprocess.call([
            shutil.which("docker") or "docker", "compose", "--project-name", "dolf-production",
            "--env-file", str(ROOT / "frontend/.env"), "-f", str(ROOT / "deploy/docker-compose.yml"),
            *operation,
        ], cwd=ROOT, env=environment)
    except Exception as error:
        message = str(error)
        for value in [backend.get("DATABASE_URL"), backend.get("SUPABASE_SERVICE_ROLE_KEY"),
                      backend.get("SUPABASE_JWT_SECRET")]:
            if value:
                message = message.replace(value, "[REDACTED]")
        print("Production startup failed: " + message[:1000])
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
