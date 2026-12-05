from sqlalchemy import create_engine, pool

import app.models.phase2  # noqa: F401 - register Phase 2 tables with Base.metadata
from alembic import context
from app.core.config import settings
from app.models.entities import Base

# Importing the model module registers every declarative table with the
# metadata used by Alembic's autogenerate and drift checks.
target_metadata = Base.metadata

config = context.config


def run_migrations() -> None:
    if context.is_offline_mode():
        context.configure(url=settings.database_url, literal_binds=True, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
    else:
        # Allow a deployment runner to keep preflight checks, write locks and
        # the upgrade in one transaction on the same connection.
        connection = config.attributes.get("connection")
        if connection is not None:
            context.configure(connection=connection, target_metadata=target_metadata)
            with context.begin_transaction():
                context.run_migrations()
            return
        engine = create_engine(settings.database_url, poolclass=pool.NullPool)
        with engine.connect() as connection:
            context.configure(connection=connection, target_metadata=target_metadata)
            with context.begin_transaction():
                context.run_migrations()


run_migrations()
