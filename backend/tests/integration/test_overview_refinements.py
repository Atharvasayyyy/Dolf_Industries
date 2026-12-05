from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest

from app.models.entities import Customer, Job, JobTag
from app.models.phase2 import Material, ProductionPlan, PurchaseOrder, PurchaseOrderItem, Supplier
from app.services.lists import purchase_orders
from app.services.management import DashboardFilters, management_snapshot
from app.utils.pagination import ListParams

pytestmark = pytest.mark.integration


def test_daily_overdue_and_recorded_blockers_exclude_closed_and_dispatched_jobs(db, monkeypatch):
    monkeypatch.setattr("app.services.management.today_india", lambda: date(2026, 12, 4))
    prefix = "REFINE-" + uuid4().hex
    customer = Customer(name=prefix)
    db.add(customer)
    db.flush()
    rows = []
    for index, status in enumerate(("active", "hold", "completed", "cancelled", "active")):
        job = Job(job_number=f"{prefix}-{index}", customer_id=customer.id,
                  status=status, delivery_date=date(2026, 12, 3), po_value=Decimal("100.10"))
        if index == 4:
            from datetime import datetime, timezone
            job.dispatched_at = datetime(2026, 12, 3, tzinfo=timezone.utc)
        db.add(job)
        rows.append(job)
    db.flush()
    tag = JobTag(job_id=rows[0].id, tag_number=prefix, quantity=1, item_rate=1)
    db.add(tag)
    db.flush()
    db.add(ProductionPlan(job_tag_id=tag.id, status="planned", drawing_available=False,
                          all_materials_available=False))
    db.flush()
    data = management_snapshot(db, DashboardFilters(q=prefix))
    assert data.delayed == data.delayed_jobs.count == 2
    assert data.delayed_jobs.value == Decimal("200.20")
    assert {job.id for job in data.delayed_jobs.jobs} == {rows[0].id, rows[1].id}
    assert data.overdue.count == 0  # Monthly bucket is intentionally different.
    assert data.delayed_jobs.jobs[0].production_blockers == ["Drawings pending", "Materials pending"]
    assert data.delayed_jobs.jobs[1].production_blockers == []  # Missing plan is unknown.


def test_expected_purchase_orders_filter_before_pagination_and_include_material_units(db):
    prefix = "EXPECTED-" + uuid4().hex
    supplier = Supplier(name=prefix)
    material = Material(name=prefix, specification="Plate", make="", unit_of_measure="kg")
    db.add_all([supplier, material])
    db.flush()
    for index, (status, delivery) in enumerate((
        ("closed", date(2026, 12, 1)), ("open", None),
        ("open", date(2026, 12, 8)), ("partially_received", date(2026, 12, 5)),
    )):
        order = PurchaseOrder(po_number=f"{prefix}-{index}", supplier_id=supplier.id,
                              po_date=date(2026, 12, 1), status=status, delivery_date=delivery)
        db.add(order)
        db.flush()
        db.add(PurchaseOrderItem(purchase_order_id=order.id, material_id=material.id,
                                 quantity=Decimal("10.125"), item_rate=Decimal("2")))
    db.flush()
    first = purchase_orders(db, ListParams(page=1, page_size=1, sort="created_at:desc", q=prefix), True)
    second = purchase_orders(db, ListParams(page=2, page_size=1, sort="created_at:desc", q=prefix), True)
    assert first.total == second.total == 2
    assert first.items[0].delivery_date < second.items[0].delivery_date
    assert first.items[0].items[0].unit_of_measure == "kg"
    assert first.items[0].items[0].material_name == prefix
    assert first.items[0].items[0].pending_qty == Decimal("10.125")
    assert first.items[0].total_amount == Decimal("20.250")
