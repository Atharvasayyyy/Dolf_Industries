import os
from collections.abc import Iterator
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, select, text, update
from sqlalchemy.orm import Session

from app.deps.auth import Principal
from app.models.entities import Permission, Profile, Role


@pytest.fixture
def db() -> Iterator[Session]:
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL must point to a migrated, disposable PostgreSQL database")
    engine = create_engine(url)
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(bind=connection, expire_on_commit=False, join_transaction_mode="create_savepoint") as session:
            yield session
        transaction.rollback()
    engine.dispose()


@pytest.fixture
def admin(db: Session) -> Principal:
    role = db.scalar(select(Role).where(Role.is_system))
    assert role
    profile = Profile(id=uuid4(), name="Test Admin", email=f"{uuid4()}@example.com", role_id=role.id)
    db.execute(text("SELECT set_config('app.current_user_id', :uid, true)"), {"uid": str(profile.id)})
    db.add(profile)
    db.flush()
    # Give last-admin tests a deterministic single active administrator even when
    # the disposable environment was bootstrapped for real Auth/E2E scenarios.
    db.execute(update(Profile).where(Profile.role_id==role.id,Profile.id!=profile.id).values(is_active=False))
    db.flush()
    perms = db.scalars(select(Permission)).all()
    return Principal(profile, role, frozenset(f"{p.module}.{p.action}" for p in perms))
