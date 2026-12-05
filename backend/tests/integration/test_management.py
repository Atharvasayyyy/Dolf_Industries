from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select

from app.deps.auth import Principal, current_user
from app.deps.db import get_db
from app.main import app
from app.models.entities import AuditLog, Customer, Invoice, Job, JobTag
from app.models.phase2 import (
    Material,
    ProductionPlan,
    ProductionStageTemplate,
    ProductionTagStage,
    StockTransaction,
)
from app.services.management import DashboardFilters, management_snapshot
from app.services.phase3 import production

pytestmark = pytest.mark.integration
TODAY = date(2026, 12, 2)


def test_admin_overview_uses_management_definitions(db,factory):
    from app.services.admin import overview
    result = overview(db)
    management = management_snapshot(db)
    assert result.total == management.total_orders
    assert result.active_order_value == management.orders_on_hand.value
    for name in ('active','hold','completed','delayed'):
        assert getattr(result,name) == getattr(management,name)
    for name in ('due_this_month','due_next_month','due_after_next_month','not_taken_up','planned','in_production'):
        assert getattr(result,name) == getattr(management,name).count


def utc(value):
    return datetime.fromisoformat(value).replace(tzinfo=timezone.utc)


@pytest.fixture
def factory(db, monkeypatch):
    monkeypatch.setattr("app.services.management.today_india", lambda: TODAY)
    prefix = "MGMT-" + uuid4().hex[:10]
    customer = Customer(name=prefix + " Client")
    db.add(customer)
    db.flush()
    specs = [
        ("new", "active", "2026-12-15", "1000.10"),
        ("planned", "hold", "2027-01-01", "2000.20"),
        ("running", "active", "2027-02-01", "3000.30"),
        ("finished", "active", "2026-12-20", "300"),
        ("cancelled", "cancelled", "2026-12-10", "9000"),
        ("last", "completed", "2027-01-10", "4000"),
        ("this", "completed", "2025-12-10", "5000"),
        ("unknown", "completed", "2026-12-10", "600"),
        ("dispatched", "active", "2026-12-10", "700"),
        ("overdue", "hold", "2025-12-10", "800"),
        ("undated", "active", None, "900"),
        ("nextyear", "active", "2027-12-10", "1100"),
        ("old", "completed", "2026-12-10", "1200"),
        ("notdispatched", "completed", "2026-12-10", "1300"),
        ("reopened", "active", "2026-12-10", "1400"),
    ]
    jobs = {}
    for index, (key, status, delivery, value) in enumerate(specs):
        job = Job(
            job_number=f"{prefix}-{key}",
            customer_id=customer.id,
            po_value=Decimal(value),
            status=status,
            delivery_date=date.fromisoformat(delivery) if delivery else None,
            updated_at=utc(f"2026-11-{index + 1:02}T10:00:00"),
        )
        if key == "last":
            job.dispatched_at = utc("2026-11-30T10:00:00")
        if key in ("this", "dispatched"):
            job.dispatched_at = utc("2026-12-01T10:00:00")
        jobs[key] = job
        db.add(job)
    db.flush()
    for key, when in [
        ("last", "2026-11-29T10:00:00"),
        ("this", "2026-11-30T20:00:00"),
        ("old", "2025-12-15T10:00:00"),
        ("notdispatched", "2026-11-15T10:00:00"),
        ("reopened", "2026-11-15T10:00:00"),
    ]:
        # CR2A-10: fixtures now populate the persisted completion column;
        # audit records remain to prove they do not drive live dashboard totals.
        jobs[key].completed_at = utc(when) if jobs[key].status == 'completed' else None
        db.add(
            AuditLog(
                table_name="jobs",
                record_id=jobs[key].id,
                job_id=jobs[key].id,
                action="STATUS_CHANGED",
                before_data={"status": "active"},
                after_data={"status": "completed"},
                created_at=utc(when),
            )
        )
    # Editing a completed job later must not move its completion date into December.
    db.add(
        AuditLog(
            table_name="jobs",
            record_id=jobs["last"].id,
            action="UPDATE",
            before_data={"status": "completed"},
            after_data={"status": "completed"},
            created_at=utc("2026-12-01T10:00:00"),
        )
    )
    tags = {}
    for key, statuses in {
        "new": [None],
        "planned": ["planned", "planned"],
        "running": ["in_production", "planned"],
        "finished": ["completed"],
        "cancelled": ["in_production"],
        "last": ["in_production"],
    }.items():
        tags[key] = []
        for i, status in enumerate(statuses):
            tag = JobTag(
                job_id=jobs[key].id, tag_number=f"{prefix}-{key}-{i}", quantity=1, item_rate=1
            )
            db.add(tag)
            db.flush()
            tags[key].append(tag)
            if status:
                db.add(
                    ProductionPlan(
                        job_tag_id=tag.id,
                        status=status,
                        drawing_available=True,
                        all_materials_available=True,
                        actual_start_date=date(2026, 11, 20 + i) if key == "running" else None,
                    )
                )
    deleted = JobTag(
        job_id=jobs["new"].id,
        tag_number=prefix + "-deleted",
        quantity=1,
        item_rate=1,
        is_deleted=True,
    )
    db.add(deleted)
    db.flush()
    db.add(
        ProductionPlan(
            job_tag_id=deleted.id,
            status="in_production",
            drawing_available=True,
            all_materials_available=True,
        )
    )
    cutting = ProductionStageTemplate(name=prefix + " Cutting", sequence=1, is_active=True)
    welding = ProductionStageTemplate(name=prefix + " Welding", sequence=2, is_active=True)
    db.add_all([cutting, welding])
    db.flush()
    db.add_all(
        [
            ProductionTagStage(
                job_tag_id=tags["running"][0].id,
                stage_template_id=cutting.id,
                planned_days=1,
                status="done",
            ),
            ProductionTagStage(
                job_tag_id=tags["running"][0].id,
                stage_template_id=welding.id,
                planned_days=1,
                status="in_progress",
            ),
            ProductionTagStage(
                job_tag_id=tags["running"][1].id,
                stage_template_id=welding.id,
                planned_days=1,
                status="in_progress",
            ),
        ]
    )
    kg = Material(name=prefix + " steel", specification="", make="", unit_of_measure="kg")
    nos = Material(name=prefix + " bolts", specification="", make="", unit_of_measure="nos")
    db.add_all([kg, nos])
    db.flush()
    for material, qty, department in [
        (kg, 5, "production"),
        (kg, 2, "site"),
        (nos, 3, "production"),
    ]:
        db.add(
            StockTransaction(
                job_id=jobs["running"].id,
                material_id=material.id,
                txn_type="outward",
                txn_date=TODAY,
                issued_qty=qty,
                issue_department=department,
                received_by="Fixture",
            )
        )
    for i, amount in enumerate(["100.10", "100.20"]):
        db.add(
            Invoice(
                job_id=jobs["running"].id,
                invoice_number=f"{prefix}-INV-{i}",
                invoice_date=TODAY,
                amount=Decimal(amount),
            )
        )
    db.add(
        Invoice(
            job_id=jobs["running"].id,
            invoice_number=prefix + "-DELETED",
            invoice_date=TODAY,
            amount=999,
            is_deleted=True,
        )
    )
    db.flush()
    return prefix, customer, jobs, welding.name


def test_every_management_total_matches_database_and_no_n_plus_one(db, factory):
    prefix, customer, jobs, stage = factory
    statements = []

    def count(*args):
        statements.append(args[2])

    event.listen(db.bind, "before_cursor_execute", count)
    try:
        snapshot = management_snapshot(db, DashboardFilters(q=prefix))
    finally:
        event.remove(db.bind, "before_cursor_execute", count)
    assert len(statements) == 5
    recorded = list(db.scalars(select(Job).where(Job.customer_id == customer.id)))
    assert snapshot.total_orders == len(recorded)
    assert snapshot.total_po_value == sum(job.po_value for job in recorded)
    for status in ["active", "hold", "completed", "cancelled"]:
        assert getattr(snapshot, status if status in ("active", "hold") else status) == sum(
            job.status == status for job in recorded
        )
    expected_pending = [
        job for job in recorded if job.status in ("active", "hold") and job.dispatched_at is None
    ]
    sections = {
        "orders_on_hand": expected_pending,
        "due_this_month": [
            job
            for job in expected_pending
            if job.delivery_date and date(2026, 12, 1) <= job.delivery_date < date(2027, 1, 1)
        ],
        "due_next_month": [
            job
            for job in expected_pending
            if job.delivery_date and date(2027, 1, 1) <= job.delivery_date < date(2027, 2, 1)
        ],
        "due_after_next_month": [
            job
            for job in expected_pending
            if job.delivery_date and job.delivery_date >= date(2027, 2, 1)
        ],
        "overdue": [
            job
            for job in expected_pending
            if job.delivery_date and job.delivery_date < date(2026, 12, 1)
        ],
        "unscheduled": [job for job in expected_pending if not job.delivery_date],
        "not_taken_up": [
            jobs[key] for key in ["new", "overdue", "undated", "nextyear", "reopened"]
        ],
        "planned": [jobs["planned"]],
        "in_production": [jobs["running"]],
        "production_finished": [jobs["finished"]],
        "completed_last_month_dispatched": [jobs["last"]],
        "completed_this_month": [jobs["this"]],
    }
    for name, expected in sections.items():
        actual = getattr(snapshot, name)
        assert actual.count == len(expected), name
        assert {row.id for row in actual.jobs} == {row.id for row in expected}, name
        assert actual.value == sum((job.po_value for job in expected), Decimal(0)), name
    assert (
        sum(
            getattr(snapshot, name).count
            for name in ["not_taken_up", "planned", "in_production", "production_finished"]
        )
        == snapshot.orders_on_hand.count
    )
    assert (
        sum(
            getattr(snapshot, name).count
            for name in [
                "due_this_month",
                "due_next_month",
                "due_after_next_month",
                "overdue",
                "unscheduled",
            ]
        )
        == snapshot.orders_on_hand.count
    )
    assert snapshot.completion_date_unknown == 1
    assert snapshot.delayed == 1
    assert snapshot.as_of == TODAY
    assert [row.id for row in snapshot.recent_jobs] == [
        job.id
        for job in sorted(recorded, key=lambda job: (job.updated_at, str(job.id)), reverse=True)[
            :10
        ]
    ]
    for item in snapshot.status_distribution:
        expected = [job for job in recorded if job.status == item["status"]]
        assert item["count"] == len(expected)
        assert item["value"] == sum((job.po_value for job in expected), Decimal(0))
    for item in snapshot.production_status:
        name = "production_finished" if item["status"] == "completed" else item["status"]
        assert item["count"] == getattr(snapshot, name).count
        assert item["value"] == getattr(snapshot, name).value
    assert snapshot.due_by_month[0]["month"] == "2026-12"
    assert snapshot.due_by_month[1]["month"] == "2027-01"
    for item in snapshot.due_by_month:
        expected = [
            job
            for job in expected_pending
            if job.delivery_date and job.delivery_date.strftime("%Y-%m") == item["month"]
        ]
        assert item["count"] == len(expected)
        assert item["value"] == sum((job.po_value for job in expected), Decimal(0))
    assert snapshot.order_value_by_due_month == snapshot.due_by_month
    running = snapshot.in_production.jobs[0]
    assert (
        running.invoiced_total
        == db.scalar(
            select(func.sum(Invoice.amount)).where(
                Invoice.job_id == running.id, ~Invoice.is_deleted
            )
        )
        == Decimal("200.30")
    )
    assert running.current_stages == [stage]  # Multiple tags in the same stage, one displayed name.
    assert running.days_since_started == 12
    assert (running.stages_done, running.stages_total, running.progress_percent) == (1, 3, 33)
    assert {item.unit: item.quantity for item in running.material_consumption} == {
        "kg": Decimal("7"),
        "nos": Decimal("3"),
    }
    legacy = production(db, DashboardFilters(q=prefix))
    assert len(legacy.in_progress) == 1
    assert legacy.in_progress[0]["material_consumed"] is None  # Never add kg and nos.
    assert [row.id for row in legacy.last_month_completed_dispatched] == [jobs["last"].id]


def test_filters_apply_to_all_aggregates_without_duplicate_department_jobs(db, factory):
    prefix, customer, jobs, _ = factory
    snapshot = management_snapshot(
        db,
        DashboardFilters(
            q=prefix,
            customer_id=customer.id,
            status="active",
            department="production",
            date_from=date(2027, 2, 1),
            date_to=date(2027, 2, 1),
        ),
    )
    assert snapshot.total_orders == 1
    assert snapshot.total_po_value == jobs["running"].po_value
    assert snapshot.in_production.count == 1
    assert {item.unit: item.quantity for item in snapshot.all_jobs[0].material_consumption} == {
        "kg": 5,
        "nos": 3,
    }
    assert snapshot.due_after_next_month.count == 1
    assert management_snapshot(db, DashboardFilters(q=prefix, department="por")).total_orders == 0
    assert (
        management_snapshot(db, DashboardFilters(q=prefix, status="completed")).orders_on_hand.count
        == 0
    )
    assert management_snapshot(db, DashboardFilters(q="DOES-NOT-EXIST")).total_po_value == 0


def test_management_api_permissions_validation_and_serialization(db, admin, factory):
    prefix, _, jobs, _ = factory
    viewer = Principal(admin.profile, admin.role, frozenset({"dashboard.view"}))
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: viewer
    try:
        with TestClient(app) as client:
            response = client.get("/api/v1/dashboards/management", params={"q": prefix})
            assert response.status_code == 200, response.text
            assert client.get("/api/v1/auth/me").status_code == 200
            assert client.get("/api/v1/jobs").status_code == 403
            data = response.json()
            assert Decimal(data["total_po_value"]) == sum(job.po_value for job in jobs.values())
            assert data["as_of"] == "2026-12-02"
            assert "completed_this_month" not in data
            assert data["all_jobs"] == []
            viewer = Principal(admin.profile, admin.role, frozenset({"dashboard.view","production.view","jobs.view"}))
            authorized = client.get("/api/v1/dashboards/management", params={"q":prefix}).json()
            assert authorized["completed_this_month"]["count"] == 1
            for params in [
                {"status": "invalid"},
                {"department": "invalid"},
                {"customer_id": "bad-id"},
                {"date_from": "2027-01-01", "date_to": "2026-12-01"},
            ]:
                assert client.get("/api/v1/dashboards/management", params=params).status_code == 422
            assert (
                client.get("/api/v1/dashboards/production", params={"q": prefix}).status_code == 200
            )
            viewer = Principal(admin.profile, admin.role, frozenset({"jobs.view"}))
            assert client.get("/api/v1/dashboards/management").status_code == 403
            assert client.get("/api/v1/dashboards/production").status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_production_rollup_preserves_separate_material_units(db, factory):
    from app.services.lists import production_jobs
    from app.utils.pagination import ListParams

    prefix, _, jobs, _ = factory
    result = production_jobs(db, ListParams(page=1, page_size=20, sort="job_number:asc", q=prefix))
    row = next(row for row in result.items if row.job_id == jobs["running"].id)
    assert row.material_consumed is None  # Unlike units must never be summed.
    assert {item.unit: item.quantity for item in row.material_consumption} == {
        "kg": Decimal("7"), "nos": Decimal("3")
    }
