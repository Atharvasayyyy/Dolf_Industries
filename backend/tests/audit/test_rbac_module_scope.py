from decimal import Decimal
from uuid import uuid4

import pytest

from app.models.entities import Customer, Job, JobTag
from tests.audit.test_rbac_security import client as client
from tests.audit.test_rbac_security import headers, staff

pytestmark = pytest.mark.integration


def test_quality_and_production_only_users_have_scoped_records_without_financial_or_stock_data(
    db, admin, client
):
    customer = Customer(name="Scope test")
    db.add(customer)
    db.flush()
    job = Job(job_number=f"SCOPE-{uuid4()}", customer_id=customer.id, po_value=Decimal("9134.11"))
    db.add(job)
    db.flush()
    tag = JobTag(job_id=job.id, tag_number="A", quantity=1, item_rate=Decimal("9134.11"))
    db.add(tag)
    db.flush()
    quality, _ = staff(db, admin, ["quality.view"])
    production, _ = staff(db, admin, ["production.view"])
    assert client.get("/api/v1/jobs", headers=headers(quality)).status_code == 403
    rows = client.get("/api/v1/quality/jobs", headers=headers(quality))
    assert rows.status_code == 200
    row = next(row for row in rows.json()["items"] if row["tag"]["id"] == str(tag.id))
    assert set(row["job"]) == {"id", "job_number", "customer_name"}
    assert set(row["tag"]) == {"id", "tag_number"}
    tags = client.get(f"/api/v1/production/jobs/{job.id}/tags", headers=headers(production))
    assert tags.status_code == 200 and "item_rate" not in tags.json()["items"][0]
    rollups = client.get("/api/v1/production/jobs", headers=headers(production))
    assert rollups.status_code == 200
    assert all("material_consumed" not in row for row in rollups.json()["items"])
    assert client.get("/api/v1/quality/jobs", headers=headers(production)).status_code == 403
