"""A deploy is ready only when its schema matches this code's migration heads."""

from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session


def migration_matches(db: Session) -> bool:
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).resolve().parents[2] / "alembic"))
    heads = set(ScriptDirectory.from_config(config).get_heads())
    try:
        return set(db.scalars(text("SELECT version_num FROM public.alembic_version"))) == heads
    except SQLAlchemyError:
        db.rollback()
        return False
