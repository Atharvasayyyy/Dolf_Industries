from datetime import date
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from app.deps.auth import current_user
from app.deps.db import get_db
from app.main import app
from app.models.entities import Customer, Invoice, Job, JobTag, Profile, Role
from app.models.phase2 import (
    Attachment,
    Material,
    ProductionStageTemplate,
    ProductionTagStage,
    ProductionUpdate,
    PurchaseOrder,
    QualityInspection,
    StockTransaction,
    Supplier,
)

pytestmark = pytest.mark.integration


def test_unknown_master_ids_return_standard_404(db, admin):
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            for path, payload in [
                ("suppliers", {"name": "Missing"}),
                ("materials", {"name": "Missing", "unit_of_measure": "kg"}),
            ]:
                result = client.put(f"/api/v1/{path}/{uuid4()}", json=payload)
                assert result.status_code == 404
                assert result.json()["error"]["code"] == "NOT_FOUND"
            assert client.get(f"/api/v1/purchase-orders/{uuid4()}").status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_lists_paginate_200_records_without_n_plus_one(db, admin):
    prefix = uuid4().hex
    customers = [Customer(name=f"{prefix}-{i:03}") for i in range(200)]
    roles = [Role(name=f"{prefix}-{i:03}") for i in range(200)]
    db.add_all([*customers, *roles])
    db.flush()
    jobs = [
        Job(
            job_number=f"{prefix}-{i:03}",
            customer_id=customers[i].id,
            status="active",
            po_value=100,
            delivery_date=date.today(),
        )
        for i in range(200)
    ]
    suppliers = [Supplier(name=f"{prefix}-{i:03}") for i in range(200)]
    materials = [
        Material(name=f"{prefix}-{i:03}", specification="", make="", unit_of_measure="kg")
        for i in range(200)
    ]
    db.add_all([*jobs, *suppliers, *materials])
    db.flush()
    for i in range(200):
        db.add(
            Profile(
                id=uuid4(),
                name=f"{prefix}-{i:03}",
                email=f"{prefix}-{i:03}@example.com",
                role_id=roles[i].id,
            )
        )
        db.add(
            PurchaseOrder(
                po_number=f"{prefix}-{i:03}",
                supplier_id=suppliers[i].id,
                po_date=date.today(),
                status="open",
            )
        )
        db.add(JobTag(job_id=jobs[i].id, tag_number=f"{prefix}-{i:03}", quantity=1, item_rate=1))
        db.add(
            Invoice(
                job_id=jobs[i].id,
                invoice_number=f"{prefix}-{i:03}",
                invoice_date=date.today(),
                amount=1,
            )
        )
        db.add(
            StockTransaction(
                material_id=materials[i].id,
                txn_type="inward",
                txn_date=date.today(),
                accepted_qty=1,
                received_qty=1,
                rejected_qty=0,
                grn_number=f"{prefix}-{i:03}",
            )
        )
    db.flush()
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    statements = []

    def record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    connection = db.connection()
    try:
        with TestClient(app) as client:
            for path in [
                "suppliers",
                "materials",
                "purchase-orders",
                "production/jobs",
                "quality/jobs",
                "stores/stock",
                "stores/transactions",
                "accounts/jobs",
                "accounts/invoices",
                "jobs",
                "customers",
                "roles",
                "users",
                "users/assignable-roles",
                "users/role-options",
                "notifications",
                "accounts/clients",
            ]:
                db.expunge_all()
                statements.clear()
                event.listen(connection, "before_cursor_execute", record)
                try:
                    response = client.get(
                        "/api/v1/" + path, params={"q": prefix, "page": 2, "page_size": 25}
                    )
                finally:
                    event.remove(connection, "before_cursor_execute", record)
                assert response.status_code == 200, (path, response.text)
                data = response.json()
                assert isinstance(data, dict) and "items" in data, path
                assert data["total"] == 200, path
                assert len(data["items"]) == 25, path
                assert (data["page"], data["page_size"]) == (2, 25), path
                assert len(statements) <= 12, (path, len(statements))
                last=client.get('/api/v1/'+path,params={'q':prefix+'-199','page_size':25})
                assert last.status_code==200,path
                assert last.json()['total']==1,path
                assert (
                    client.get("/api/v1/" + path, params={"page_size": 101}).status_code == 422
                ), path
    finally:
        app.dependency_overrides.clear()


def test_scoped_lists_page_200_records_with_bounded_queries(db, admin):
    prefix = uuid4().hex
    customer = Customer(name=prefix)
    db.add(customer)
    db.flush()
    job = Job(job_number=prefix, customer_id=customer.id, po_value=0)
    material = Material(name=prefix, specification="", make="", unit_of_measure="kg")
    db.add_all([job, material])
    db.flush()
    tags = [
        JobTag(job_id=job.id, tag_number=f"{prefix}-{i}", quantity=1, item_rate=0)
        for i in range(200)
    ]
    templates = [
        ProductionStageTemplate(name=f"{prefix}-{i}", sequence=100 + i, is_active=True)
        for i in range(200)
    ]
    db.add_all([*tags, *templates])
    db.flush()
    for i in range(200):
        db.add(
            ProductionTagStage(
                job_tag_id=tags[0].id,
                stage_template_id=templates[i].id,
                planned_days=1,
                status="pending",
            )
        )
        db.add(
            ProductionUpdate(
                job_tag_id=tags[0].id, update_date=date.today(), current_status="started"
            )
        )
        db.add(
            QualityInspection(
                job_tag_id=tags[0].id,
                inspection_type="in_process",
                call_raised_date=date.today(),
                result="pending",
            )
        )
        db.add(
            Invoice(
                job_id=job.id, invoice_number=f"{prefix}-{i}", invoice_date=date.today(), amount=1
            )
        )
        db.add(
            StockTransaction(
                txn_type="outward",
                material_id=material.id,
                job_id=job.id,
                txn_date=date.today(),
                issued_qty=1,
                received_by="Test",
                issue_department="production",
            )
        )
        db.add(
            Attachment(
                entity_type="jobs",
                entity_id=job.id,
                job_id=job.id,
                file_name=f"{prefix}-{i}.pdf",
                storage_path=f"cr2a/{prefix}/{i}",
                content_type="application/pdf",
                size_bytes=1,
                uploaded_by=admin.profile.id,
                upload_status="ready",
            )
        )
    db.flush()
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    statements = []

    def record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    connection = db.connection()
    try:
        with TestClient(app) as client:
            cases = [
                (f"jobs/{job.id}/tags", {}),
                (f"jobs/{job.id}/invoices", {}),
                (f"production/jobs/{job.id}/tags", {}),
                ("production/stages", {"q": prefix}),
                (f"production/tags/{tags[0].id}/stages", {}),
                (f"production/tags/{tags[0].id}/updates", {}),
                (f"quality/tags/{tags[0].id}/inspections", {}),
                (f"jobs/{job.id}/materials", {}),
                ("attachments", {"entity_type": "jobs", "entity_id": str(job.id)}),
            ]
            for path, filters in cases:
                statements.clear()
                event.listen(connection, "before_cursor_execute", record)
                try:
                    response = client.get(
                        "/api/v1/" + path, params={**filters, "page": 2, "page_size": 25}
                    )
                finally:
                    event.remove(connection, "before_cursor_execute", record)
                assert response.status_code == 200, (path, response.text)
                assert len(response.json()["items"]) == 25, path
                assert response.json()["total"] == 200, path
                assert len(statements) <= 12, (path, len(statements))
    finally:
        app.dependency_overrides.clear()
