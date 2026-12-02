"""Run commands against the disposable audit Supabase; never print generated keys."""

import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BACKEND = ROOT / "backend"
WORKDIR = ROOT / "docs/AUDIT/local-supabase"


def environment():
    result = subprocess.run(
        [
            shutil.which("supabase.cmd") or "supabase",
            "status",
            "--workdir",
            str(WORKDIR),
            "-o",
            "json",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    config = json.loads(result.stdout)
    env = dict(os.environ)
    db_url = config["DB_URL"].replace("postgresql://", "postgresql+psycopg://", 1)
    if "127.0.0.1:15422/" not in db_url:
        raise RuntimeError("Refusing a database outside the isolated audit port")
    env.update(
        DATABASE_URL=db_url,
        TEST_DATABASE_URL=db_url,
        SUPABASE_URL=config["API_URL"],
        SUPABASE_SERVICE_ROLE_KEY=config["SERVICE_ROLE_KEY"],
        SUPABASE_JWT_SECRET=config["JWT_SECRET"],
        VITE_SUPABASE_URL=config["API_URL"],
        VITE_SUPABASE_ANON_KEY=config["ANON_KEY"],
        VITE_API_URL="/api/v1",
        RUN_SUPABASE_STORAGE_TEST="1",
        PYTHONPATH=str(BACKEND),
    )
    return env


if __name__ == "__main__":
    env = environment()
    command = sys.argv[1:]
    if command == ["check"]:
        print("Disposable Supabase ready: Auth 127.0.0.1:15421, DB 127.0.0.1:15422 (keys withheld)")
    elif command == ["bootstrap"]:
        os.environ.update(env)
        sys.path.insert(0, str(BACKEND))
        from sqlalchemy import select

        from app.core.db import SessionLocal
        from app.models.entities import Profile

        email = "audit-admin@rbac.example.com"
        with SessionLocal() as db:
            exists = db.scalar(select(Profile.id).where(Profile.email == email))
        if exists:
            print("Disposable audit Super Admin already exists; credentials retained privately.")
        else:
            password = secrets.token_urlsafe(24)
            from scripts.create_super_admin import main

            sys.argv = [
                "create_super_admin",
                "--email",
                email,
                "--password",
                password,
                "--name",
                "Audit Super Admin",
            ]
            main()
            Path(tempfile.gettempdir(), "dolf-rbac-audit-admin.json").write_text(
                json.dumps({"email": email, "password": password}), encoding="utf-8"
            )
    else:
        raise SystemExit(subprocess.run(command, cwd=BACKEND, env=env).returncode)
