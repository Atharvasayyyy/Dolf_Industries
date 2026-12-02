import csv
import io
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from sqlalchemy import func, select

from app.deps.auth import Principal, current_user
from app.deps.db import get_db
from app.main import app
from app.models.entities import AuditLog, Customer, Invoice, Job
from app.models.phase2 import Material, StockTransaction
from app.services.phase3 import notifications

pytestmark = pytest.mark.integration
TODAY = date(2026, 12, 2)


@pytest.fixture
def operations(db, monkeypatch):
    monkeypatch.setattr("app.services.phase3.today_india", lambda: TODAY)
    monkeypatch.setattr("app.services.admin.today_india", lambda: TODAY)
    prefix = "OPS-" + uuid4().hex[:10]
    customer = Customer(name='=HYPERLINK("https://example.invalid","client")')
    db.add(customer)
    db.flush()
    jobs = {}
    for key, offset, status in [
        ("late", -1, "active"),
        ("today", 0, "hold"),
        ("seven", 7, "active"),
        ("eight", 8, "active"),
        ("completed", -1, "completed"),
        ("cancelled", 0, "cancelled"),
        ("dispatched", -1, "active"),
        ("dispatched-due", 0, "active"),
        ("undated", None, "active"),
    ]:
        job = Job(
            job_number=prefix + "-" + key,
            customer_id=customer.id,
            po_number="@SUM(1,2)",
            po_value=Decimal("100.10"),
            status=status,
            delivery_date=TODAY + timedelta(days=offset) if offset is not None else None,
        )
        if key.startswith("dispatched"):
            job.dispatched_at = datetime(2026, 12, 1, tzinfo=timezone.utc)
        db.add(job)
        jobs[key] = job
    db.flush()
    invoices = [
        Invoice(
            job_id=jobs["late"].id,
            invoice_number=prefix + "-INV",
            invoice_date=TODAY,
            amount=Decimal("0.10"),
            notes="=SUM(1,2)",
        ),
        Invoice(
            job_id=jobs["late"].id,
            invoice_number=prefix + "-REMOVED",
            invoice_date=TODAY,
            amount=999,
            is_deleted=True,
        ),
    ]
    material = Material(name=prefix + " Steel", make="", specification="", unit_of_measure="kg")
    db.add_all(invoices + [material])
    db.flush()
    stock = [
        StockTransaction(
            txn_type="inward",
            material_id=material.id,
            job_id=jobs["late"].id,
            txn_date=TODAY,
            received_qty=5,
            accepted_qty=0,
            rejected_qty=5,
            rejection_reason="Rejected",
            grn_number=prefix + "-GRN",
        ),
        StockTransaction(
            txn_type="adjustment",
            material_id=material.id,
            txn_date=TODAY,
            adjustment_qty=Decimal("-1.125"),
            reason="Stock check",
        ),
    ]
    db.add_all(stock)
    db.flush()
    return prefix, jobs, invoices, stock


def client_for(db, admin, permissions):
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: Principal(
        admin.profile, admin.role, frozenset(permissions)
    )
    return TestClient(app)


def test_notification_rules_and_refresh_are_read_only_and_stable(db, admin, operations):
    prefix, jobs, _, _ = operations
    before = db.scalar(select(func.count()).select_from(AuditLog))
    first = notifications(db)
    second = notifications(db)
    first_jobs = [item for item in first if item.job_number and item.job_number.startswith(prefix)]
    second_jobs = [
        item for item in second if item.job_number and item.job_number.startswith(prefix)
    ]
    assert [item.model_dump() for item in first_jobs] == [item.model_dump() for item in second_jobs]
    assert {(item.job_number.removeprefix(prefix + "-"), item.kind) for item in first_jobs} == {
        ("late", "delayed"),
        ("today", "due"),
        ("seven", "due"),
        ("dispatched-due", "due"),
    }
    assert len({item.id for item in first}) == len(first)
    for item in first_jobs:
        job = next(job for job in jobs.values() if job.job_number == item.job_number)
        assert item.href == f"/jobs/{job.id}"
        assert item.customer_name.startswith("=HYPERLINK")
        assert item.delivery_date == job.delivery_date
        assert item.created_at == job.updated_at
    assert db.scalar(select(func.count()).select_from(AuditLog)) == before
    try:
        with client_for(db, admin, {"dashboard.view"}) as client:
            one = client.get("/api/v1/notifications")
            two = client.get("/api/v1/notifications")
            assert one.status_code == two.status_code == 200
            assert [item["id"] for item in one.json()] == [item["id"] for item in two.json()]
        with client_for(db, admin, {"jobs.view"}) as client:
            assert client.get("/api/v1/notifications").status_code == 403
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "kind,permission",
    [
        ("jobs", "jobs.export"),
        ("invoices", "invoices.export"),
        ("stock-transactions", "stores.export"),
    ],
)
def test_exports_enforce_specific_permissions_and_formats(db, admin, operations, kind, permission):
    prefix, _, _, _ = operations
    try:
        with client_for(db, admin, {"jobs.view", "invoices.view", "stores.view"}) as client:
            assert client.get("/api/v1/exports/" + kind).status_code == 403
        with client_for(db, admin, {permission}) as client:
            response = client.get(
                "/api/v1/exports/" + kind,
                params={"q": prefix} if kind != "stock-transactions" else {},
            )
            assert response.status_code == 200, response.text
            assert response.headers["content-type"].startswith("text/csv")
            assert response.headers["content-disposition"] == f'attachment; filename="{kind}.csv"'
            assert response.content.startswith(b"\xef\xbb\xbf")
            rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
            assert rows
            xlsx = client.get(
                "/api/v1/exports/" + kind,
                params={"fmt": "xlsx", **({"q": prefix} if kind != "stock-transactions" else {})},
            )
            assert xlsx.status_code == 200
            assert (
                xlsx.headers["content-type"]
                == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            )
            assert xlsx.headers["content-disposition"] == f'attachment; filename="{kind}.xlsx"'
            workbook = load_workbook(io.BytesIO(xlsx.content))
            sheet = workbook.active
            assert sheet is not None and sheet.max_row == len(rows) + 1
            assert all(cell.data_type != "f" for row in sheet for cell in row)
            assert client.get("/api/v1/exports/" + kind, params={"fmt": "pdf"}).status_code == 422
            for other in ["jobs", "invoices", "stock-transactions"]:
                if other != kind:
                    assert client.get("/api/v1/exports/" + other).status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_export_data_search_empty_headers_notes_and_zero_quantities(db, admin, operations):
    prefix, jobs, invoices, stock = operations

    def read(response):
        assert response.status_code == 200, response.text
        return list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))

    try:
        with client_for(db, admin, {"jobs.view", "invoices.view", "stores.view", "jobs.export", "invoices.export", "stores.export"}) as client:
            rows = read(client.get("/api/v1/exports/jobs", params={"q": prefix + "-late"}))
            assert len(rows) == 1
            assert rows[0]["job_number"] == jobs["late"].job_number
            assert Decimal(rows[0]["po_value"]) == jobs["late"].po_value
            assert Decimal(rows[0]["invoiced_total"]) == Decimal("0.10")
            assert rows[0]["customer_name"].startswith("'=HYPERLINK")
            assert rows[0]["po_number"] == "'@SUM(1,2)"
            rows = read(client.get("/api/v1/exports/invoices", params={"q": prefix}))
            assert len(rows) == 1
            assert rows[0]["invoice_number"] == invoices[0].invoice_number
            assert rows[0]["notes"] == "'=SUM(1,2)"
            assert Decimal(rows[0]["amount"]) == invoices[0].amount
            xlsx = client.get("/api/v1/exports/invoices", params={"q": prefix, "fmt": "xlsx"})
            sheet = load_workbook(io.BytesIO(xlsx.content)).active
            values = list(sheet.values)
            notes_index = values[0].index("notes")
            assert values[1][notes_index] == "=SUM(1,2)"
            rows = read(client.get("/api/v1/exports/stock-transactions"))
            by_id = {row["id"]: row for row in rows}
            assert Decimal(by_id[str(stock[0].id)]["accepted_qty"]) == Decimal(0)
            assert by_id[str(stock[0].id)]["unit_of_measure"] == "kg"
            assert Decimal(by_id[str(stock[1].id)]["adjustment_qty"]) == Decimal("-1.125")
            for kind, header in [("jobs", "job_number"), ("invoices", "invoice_number")]:
                response = client.get(
                    "/api/v1/exports/" + kind, params={"q": "NO-MATCH-" + uuid4().hex}
                )
                assert read(response) == []
                assert header in response.text
                empty_xlsx = client.get(
                    "/api/v1/exports/" + kind,
                    params={"q": "NO-MATCH-" + uuid4().hex, "fmt": "xlsx"},
                )
                assert load_workbook(io.BytesIO(empty_xlsx.content)).active.max_row == 1
    finally:
        app.dependency_overrides.clear()
