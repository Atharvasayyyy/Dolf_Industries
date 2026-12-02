"""Exercise the real demo command twice against a newly migrated disposable DB."""
import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration


def test_seed_empty_database_and_rerun(db: Session):
    source = db.get_bind().engine.url
    assert source.host in ('127.0.0.1','localhost')
    name = f'cr2a_seed_{uuid4().hex}'
    maintenance = create_engine(source, isolation_level='AUTOCOMMIT')
    url = source.set(database=name)
    env = {**os.environ, 'DATABASE_URL':url.render_as_string(hide_password=False)}
    cwd = Path(__file__).resolve().parents[2]
    with maintenance.connect() as conn:
        conn.execute(text(f'CREATE DATABASE {name}'))
    target = create_engine(url)
    try:
        migration = subprocess.run([sys.executable,'-m','alembic','upgrade','head'],
                                   cwd=cwd,env=env,capture_output=True,text=True)
        assert migration.returncode == 0, migration.stderr[-2000:]
        with target.begin() as conn:
            conn.execute(text("""INSERT INTO profiles(id,name,email,role_id,is_active)
                SELECT :id,'Seed test','seed-test@example.com',id,true FROM roles WHERE is_system"""),
                         {'id':uuid4()})
        counts = []
        for _ in range(2):
            result = subprocess.run([sys.executable,'-m','scripts.seed_demo','--confirm-demo'],
                                    cwd=cwd,env=env,capture_output=True,text=True)
            assert result.returncode == 0, result.stderr[-3000:]
            with target.connect() as conn:
                counts.append({table:conn.scalar(text(f'SELECT count(*) FROM {table}')) for table in (
                    'customers','jobs','job_tags','materials','suppliers','purchase_orders','roles')})
        assert counts[0] == counts[1] == {
            'customers':2,'jobs':3,'job_tags':3,'materials':1,'suppliers':1,'purchase_orders':1,'roles':6}
        # Exercise downgrade/re-upgrade with seeded data, not just an empty schema.
        for direction, revision in [('downgrade','0012'),('upgrade','head')]:
            result = subprocess.run([sys.executable,'-m','alembic',direction,revision],
                                    cwd=cwd,env=env,capture_output=True,text=True)
            assert result.returncode == 0, result.stderr[-2000:]
        with target.connect() as conn:
            assert conn.scalar(text('SELECT count(*) FROM jobs')) == 3
    finally:
        target.dispose()
        with maintenance.connect() as conn:
            conn.execute(text(f'DROP DATABASE {name} WITH (FORCE)'))
        maintenance.dispose()
