import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.deps.db import get_db
from app.main import app

pytestmark = pytest.mark.integration


def test_ready_current_and_drifted(db):
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as client:
            response = client.get('/health/ready')
            assert response.status_code == 200
            assert response.json() == {'status':'ok'}
            db.execute(text("UPDATE alembic_version SET version_num='0006'"))
            response = client.get('/health/ready')
            assert response.status_code == 503
            assert response.json() == {'status':'migration_mismatch'}
    finally:
        app.dependency_overrides.clear()
