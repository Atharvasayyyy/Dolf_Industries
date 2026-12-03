from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.deps.auth import Principal, current_user
from app.deps.db import get_db
from app.main import app
from app.schemas.admin import CustomerIn, JobCreate, TagIn
from app.services.admin import save_customer, save_job

pytestmark = pytest.mark.integration


def test_search_jobs_tags_po_slashes_and_deduplication(db, admin):
    prefix = uuid4().hex
    customer = save_customer(db, CustomerIn(name="Search client"))
    job = save_job(
        db,
        JobCreate(
            job_number=f"{prefix}/26-27",
            customer_id=customer.id,
            po_number=f"PO/{prefix}",
            tags=[
                TagIn(tag_number=f"T/{prefix}/{index}", quantity=1, item_rate=0)
                for index in range(2)
            ],
        ),
    )
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    try:
        with TestClient(app) as client:
            for term in [f"T/{prefix}", f"PO/{prefix}", job.job_number]:
                result = client.get("/api/v1/search", params={"q": term})
                assert result.status_code == 200
                assert isinstance(result.json(), dict)
                assert result.json()["total"] == 1
                assert result.json()["items"][0]["id"] == str(job.id)
            app.dependency_overrides[current_user] = lambda: Principal(
                admin.profile, admin.role, frozenset({"accounts.view"})
            )
            assert client.get("/api/v1/search", params={"q": prefix}).status_code == 403
    finally:
        app.dependency_overrides.clear()
