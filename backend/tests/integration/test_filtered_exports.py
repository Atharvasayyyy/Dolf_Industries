import csv
import io
from datetime import date
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.deps.auth import Principal, current_user
from app.deps.db import get_db
from app.main import app
from app.models.entities import AuditLog
from app.models.phase2 import Material
from app.schemas.admin import CustomerIn, InvoiceIn, JobCreate
from app.schemas.phase2 import InwardIn
from app.services import admin as svc
from app.services.phase2 import inward

pytestmark = pytest.mark.integration


def test_accounts_export_matches_server_filters_and_is_audited(db, admin):
    prefix = uuid4().hex
    clients = [svc.save_customer(db, CustomerIn(name=f"{prefix}-{i}")) for i in range(2)]
    jobs = [
        svc.save_job(
            db,
            JobCreate(
                job_number=f"{prefix}-{i}",
                customer_id=clients[i].id,
                po_value=100,
                delivery_date=date(2026, 12, 10),
            ),
        )
        for i in range(2)
    ]
    svc.save_invoice(
        db, jobs[0].id, InvoiceIn(invoice_number=prefix, invoice_date=date(2026, 12, 2), amount=25)
    )
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    try:
        with TestClient(app) as client:
            filters = {
                "customer_id": str(clients[0].id),
                "invoice_from": "2026-12-01",
                "invoice_to": "2026-12-03",
                "invoiced": "true",
                "status": "active",
            }
            response = client.get("/api/v1/exports/accounts", params=filters)
            assert response.status_code == 200
            rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
            assert [row["job_number"] for row in rows] == [jobs[0].job_number]
            log = db.scalars(
                select(AuditLog)
                .where(AuditLog.action == "ACCOUNTS_EXPORT")
                .order_by(AuditLog.created_at.desc())
            ).first()
            assert log.after_data["filters"]["customer_id"] == str(clients[0].id)
            response = client.get(
                "/api/v1/exports/accounts", params={**filters, "report": "invoices"}
            )
            rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
            assert [row["invoice_number"] for row in rows] == [prefix]
            app.dependency_overrides[current_user] = lambda: Principal(
                admin.profile, admin.role, frozenset({"accounts.view"})
            )
            assert client.get("/api/v1/exports/accounts", params=filters).status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_stock_export_honours_material_job_type_and_date_filters(db, admin):
    prefix = uuid4().hex
    materials = [
        Material(name=f"{prefix}-{i}", specification="", make="", unit_of_measure="kg")
        for i in range(2)
    ]
    db.add_all(materials)
    db.flush()
    for index in range(2):
        inward(
            db,
            InwardIn(
                material_id=materials[index].id,
                txn_date=date(2026, 12, index + 1),
                received_qty=1,
                accepted_qty=1,
                rejected_qty=0,
                grn_number=f"{prefix}-{index}",
            ),
        )
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    try:
        with TestClient(app) as client:
            response = client.get(
                "/api/v1/exports/stock-transactions",
                params={
                    "material_id": str(materials[1].id),
                    "txn_type": "inward",
                    "date_from": "2026-12-02",
                    "date_to": "2026-12-02",
                },
            )
            assert response.status_code == 200
            rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
            assert [row["grn_number"] for row in rows] == [prefix + "-1"]
            assert (
                client.get(
                    "/api/v1/exports/stock-transactions",
                    params={"date_from": "2026-12-03", "date_to": "2026-12-01"},
                ).status_code
                == 422
            )
    finally:
        app.dependency_overrides.clear()
