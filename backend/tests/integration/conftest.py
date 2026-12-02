"""Committed concurrency/migration tests get their own short-lived local database."""
import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text


@pytest.fixture
def isolated_database(db):
    source = db.get_bind().engine.url
    assert source.host in ('127.0.0.1','localhost')
    name = 'cr2a_' + uuid4().hex
    maintenance = create_engine(source,isolation_level='AUTOCOMMIT')
    with maintenance.connect() as connection:
        connection.execute(text(f'CREATE DATABASE {name}'))
    url = source.set(database=name)
    target = create_engine(url)
    try:
        result = subprocess.run([sys.executable,'-m','alembic','upgrade','head'],
            cwd=Path(__file__).resolve().parents[2],
            env={**os.environ,'DATABASE_URL':url.render_as_string(hide_password=False)},
            capture_output=True,text=True)
        assert result.returncode == 0, result.stderr[-2000:]
        yield target
    finally:
        target.dispose()
        with maintenance.connect() as connection:
            connection.execute(text(f'DROP DATABASE {name} WITH (FORCE)'))
        maintenance.dispose()
