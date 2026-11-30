"""Run from backend: python -m scripts.create_super_admin --email ... --password ... --name ..."""
import argparse

from sqlalchemy import select

from app.core.db import SessionLocal
from app.models.entities import Role
from app.schemas.admin import UserIn
from app.services.admin import create_user


def main() -> None:
    parser = argparse.ArgumentParser(description="Create the first Super Admin (password >= 12 characters)")
    for field in ("email", "password", "name"):
        parser.add_argument(f"--{field}", required=True)
    args = parser.parse_args()
    with SessionLocal() as db, db.begin():
        role = db.scalar(select(Role).where(Role.name == "Super Admin", Role.is_system))
        if role is None:
            raise SystemExit("Run alembic upgrade head first")
        create_user(db, UserIn(email=args.email, password=args.password, name=args.name, role_id=role.id))
    print("Super Admin created. Sign in using the supplied email and password.")


if __name__ == "__main__":
    main()
