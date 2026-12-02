"""Accounts regression checks against PostgreSQL records.

The shared db fixture owns the outer transaction and always rolls it back.
No service used here commits or creates an external Auth account.
"""
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select
from sqlalchemy.orm import Session

from app.deps.auth import Principal, current_user
from app.deps.db import get_db
from app.main import app
from app.models.entities import Invoice, Job, JobTag
from app.schemas.admin import CustomerIn, InvoiceIn, JobCreate
from app.services.admin import save_customer, save_invoice, save_job
from app.services.phase3 import account_invoices, account_jobs

pytestmark = pytest.mark.integration


@pytest.fixture
def ledger(db: Session, admin: Principal):
    prefix = f"ACCT-TEST-{uuid4().hex[:10]}"
    client = save_customer(db, CustomerIn(name=f"{prefix} Client"))
    jobs = [save_job(db, JobCreate(job_number=f"{prefix}-{index}", customer_id=client.id,
                                  po_number=f"{prefix}-PO-{index}", po_value=Decimal(value),
                                  delivery_date=date(2026, 12, index + 1)))
            for index, value in enumerate(["1000.00", "100.00", "200.00"])]
    for index, value in enumerate(["250.00", "250.00", "0.10", "0.20"]):
        save_invoice(db, jobs[0].id, InvoiceIn(invoice_number=f"{prefix}-INV-{index}",
                     invoice_date=date(2026, 11, 1), amount=Decimal(value), notes="Stage invoice"))
    deleted = save_invoice(db, jobs[0].id, InvoiceIn(invoice_number=f"{prefix}-DELETED",
                           invoice_date=date(2026, 11, 1), amount=Decimal("9999.00")))
    deleted.is_deleted = True
    save_invoice(db, jobs[1].id, InvoiceIn(invoice_number=f"{prefix}-OVER",
                 invoice_date=date(2026, 12, 1), amount=Decimal("150.00"), notes="Final invoice"))
    db.add_all([JobTag(job_id=jobs[0].id, tag_number=f"TAG-{index}",
                       quantity=Decimal(1), item_rate=Decimal(0)) for index in range(3)])
    db.flush()
    return prefix, client, jobs


def test_accounts_exact_aggregation_no_double_counting(db: Session, ledger):
    prefix, _, jobs = ledger
    statements = []

    def record(connection, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    connection = db.connection()
    event.listen(connection, "before_cursor_execute", record)
    try:
        rows = {row.id: row for row in account_jobs(db, q=prefix)}
    finally:
        event.remove(connection, "before_cursor_execute", record)
    assert len(statements) == 1  # One grouped query, including invoice counts and totals.
    assert rows[jobs[0].id].invoiced_total == Decimal("500.30")
    assert rows[jobs[0].id].invoice_count == 4
    assert rows[jobs[0].id].balance_not_invoiced == Decimal("499.70")
    assert rows[jobs[1].id].invoiced_total == Decimal("150.00")
    assert rows[jobs[1].id].balance_not_invoiced == Decimal("0.00")
    assert rows[jobs[2].id].invoice_count == 0
    assert rows[jobs[2].id].invoiced_total == Decimal("0.00")
    assert rows[jobs[2].id].balance_not_invoiced == Decimal("200.00")
    assert sum(row.balance_not_invoiced for row in rows.values()) == Decimal("699.70")
    # Compare each result with independent sums of the actual invoice rows.
    for job_id, row in rows.items():
        recorded = db.scalar(select(func.coalesce(func.sum(Invoice.amount), 0)).where(
            Invoice.job_id == job_id, Invoice.is_deleted.is_(False)))
        assert row.invoiced_total == recorded


def test_accounts_filters_and_invoice_notes(db: Session, ledger):
    prefix, client, jobs = ledger
    assert len(account_jobs(db, q=client.name)) == 3
    assert [row.id for row in account_jobs(db, q=f"{prefix}-PO-1")] == [jobs[1].id]
    assert len(account_jobs(db, q=prefix, customer_id=client.id, status="active")) == 3
    assert account_jobs(db, q=prefix, status="completed") == []
    assert [row.id for row in account_jobs(db, q=prefix, date_from=date(2026, 12, 2),
                                         date_to=date(2026, 12, 2))] == [jobs[1].id]
    november = account_invoices(db, q=prefix, date_from=date(2026, 11, 1), date_to=date(2026, 11, 30))
    assert len(november) == 4
    assert all(row.notes == "Stage invoice" for row in november)
    assert all("DELETED" not in row.invoice_number for row in account_invoices(db, q=prefix))


def test_accounts_view_does_not_grant_invoice_mutations(db: Session, admin: Principal, ledger):
    prefix, _, jobs = ledger
    viewer = Principal(admin.profile, admin.role, frozenset({"accounts.view"}))
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: viewer
    try:
        with TestClient(app) as client:
            response = client.get("/api/v1/accounts/jobs", params={"q": prefix})
            assert response.status_code == 200
            assert len(response.json()["items"]) == 3
            response = client.get("/api/v1/accounts/invoices", params={"q": prefix})
            assert response.status_code == 200
            assert len(response.json()["items"]) == 5
            assert {row["notes"] for row in response.json()["items"]} == {"Stage invoice", "Final invoice"}
            summary = client.get("/api/v1/accounts/summary")
            assert summary.status_code == 200
            expected_po = expected_invoiced = expected_balance = Decimal(0)
            for job in db.scalars(select(Job)):
                billed = db.scalar(select(func.coalesce(func.sum(Invoice.amount), 0)).where(
                    Invoice.job_id == job.id, Invoice.is_deleted.is_(False)))
                expected_po += job.po_value
                expected_invoiced += billed
                expected_balance += max(job.po_value - billed, Decimal(0))
            assert Decimal(summary.json()["total_po_value"]) == expected_po
            assert Decimal(summary.json()["total_invoiced"]) == expected_invoiced
            assert Decimal(summary.json()["total_not_invoiced"]) == expected_balance
            invoice_id = response.json()["items"][0]["id"]
            payload = {"invoice_number": f"{prefix}-UNAUTHORIZED", "invoice_date": "2026-12-01", "amount": "1.00"}
            assert client.post(f"/api/v1/jobs/{jobs[0].id}/invoices", json=payload).status_code == 403
            assert client.put(f"/api/v1/jobs/{jobs[0].id}/invoices/{invoice_id}", json=payload).status_code == 403
            assert client.delete(f"/api/v1/jobs/{jobs[0].id}/invoices/{invoice_id}").status_code == 403
            viewer.permissions = frozenset()
            assert client.get("/api/v1/accounts/jobs").status_code == 403
    finally:
        app.dependency_overrides.clear()
