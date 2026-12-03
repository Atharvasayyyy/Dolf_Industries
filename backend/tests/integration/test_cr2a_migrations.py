import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.entities import AuditLog, Customer, Job, JobTag
from app.models.phase2 import ProductionPlan

pytestmark = pytest.mark.integration


def test_new_migrations_preflight_backfill_and_preserve_data(isolated_database):
    engine = isolated_database
    env = {**os.environ, "DATABASE_URL": engine.url.render_as_string(hide_password=False)}

    def migrate(direction, revision, succeeds=True):
        result = subprocess.run(
            [sys.executable, "-m", "alembic", direction, revision],
            cwd=Path(__file__).resolve().parents[2],
            env=env,
            capture_output=True,
            text=True,
        )
        assert (result.returncode == 0) == succeeds, result.stderr[-2000:]
        return result.stdout + result.stderr

    with Session(engine) as db, db.begin():
        customer = Customer(name="Migration fixture")
        db.add(customer)
        db.flush()
        jobs = [
            Job(job_number=f"MIG-{i}", customer_id=customer.id, status="completed")
            for i in range(2)
        ]
        db.add_all(jobs)
        db.flush()
        tag = JobTag(job_id=jobs[0].id, tag_number="MIG-TAG", quantity=1, item_rate=0)
        db.add(tag)
        db.flush()
        plan = ProductionPlan(
            job_tag_id=tag.id,
            drawing_available=False,
            all_materials_available=False,
            status="planned",
            manufacturing_days=1,
        )
        db.add(plan)
        db.flush()
        plan_id = plan.id
        known, unknown = jobs[0].id, jobs[1].id
        for year in (2025, 2026):
            db.add(
                AuditLog(
                    table_name="jobs",
                    record_id=known,
                    job_id=known,
                    actor_id=None,
                    action="STATUS_CHANGED",
                    before_data={"status": "active"},
                    after_data={"status": "completed"},
                    created_at=datetime(year, 1, 1, tzinfo=timezone.utc),
                )
            )
    migrate("downgrade", "0013")
    with engine.begin() as conn:
        conn.execute(
            text("UPDATE production_plans SET manufacturing_days=1.5 WHERE id=:id"), {"id": plan_id}
        )
    output = migrate("upgrade", "head", False)
    assert "Invalid production plans" in output and str(plan_id) in output
    with engine.begin() as conn:
        assert conn.scalar(text("SELECT version_num FROM alembic_version")) == "0013"
        conn.execute(
            text("UPDATE production_plans SET manufacturing_days=1 WHERE id=:id"), {"id": plan_id}
        )
    migrate("upgrade", "0014")
    ids = [uuid4(), uuid4()]
    with engine.begin() as conn:
        for uid, name in zip(ids, ("Migration duplicate", "migration duplicate")):
            conn.execute(
                text("INSERT INTO suppliers(id,name) VALUES(:id,:name)"), {"id": uid, "name": name}
            )
    output = migrate("upgrade", "head", False)
    assert "Duplicate suppliers.name" in output and all(str(uid) in output for uid in ids)
    with engine.begin() as conn:
        assert conn.scalar(text("SELECT count(*) FROM suppliers")) == 2
        assert conn.scalar(text("SELECT version_num FROM alembic_version")) == "0014"
        conn.execute(
            text("UPDATE suppliers SET name='Resolved supplier' WHERE id=:id"), {"id": ids[1]}
        )
    output = migrate("upgrade", "head")
    assert (
        "backfilled: 1" in output
        and "unknown (not guessed): 1" in output
        and str(unknown) in output
    )
    with engine.connect() as conn:
        assert conn.scalar(
            text("SELECT completed_at FROM jobs WHERE id=:id"), {"id": known}
        ) == datetime(2026, 1, 1, tzinfo=timezone.utc)
        assert (
            conn.scalar(text("SELECT completed_at FROM jobs WHERE id=:id"), {"id": unknown}) is None
        )
        assert conn.scalar(text("SELECT count(*) FROM jobs")) == 2
    for direction, revision in [("downgrade", "0012"), ("upgrade", "head")]:
        migrate(direction, revision)
    with engine.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM jobs")) == 2
        assert conn.scalar(text("SELECT count(*) FROM production_plans")) == 1


def test_identifier_preflight_reports_po_grn_and_whitespace(isolated_database):
    from datetime import date

    from app.models.phase2 import Material, PurchaseOrder, StockTransaction, Supplier

    engine = isolated_database
    env = {**os.environ, "DATABASE_URL": engine.url.render_as_string(hide_password=False)}

    def migrate(direction, revision, succeeds=True):
        result = subprocess.run(
            [sys.executable, "-m", "alembic", direction, revision],
            cwd=Path(__file__).resolve().parents[2],
            env=env,
            capture_output=True,
            text=True,
        )
        assert (result.returncode == 0) == succeeds, result.stderr[-2000:]
        return result.stdout + result.stderr

    with Session(engine) as db, db.begin():
        supplier = Supplier(name="Reference fixture")
        material = Material(
            name="Reference material", specification="", make="", unit_of_measure="kg"
        )
        db.add_all([supplier, material])
        db.flush()
        pos = [
            PurchaseOrder(
                po_number=f"REF-PO-{i}",
                supplier_id=supplier.id,
                po_date=date.today(),
                status="open",
            )
            for i in range(2)
        ]
        txns = [
            StockTransaction(
                material_id=material.id,
                txn_type="inward",
                txn_date=date.today(),
                received_qty=1,
                accepted_qty=1,
                rejected_qty=0,
                grn_number=f"REF-GRN-{i}",
            )
            for i in range(2)
        ]
        db.add_all([*pos, *txns])
        db.flush()
        po_ids = [row.id for row in pos]
        txn_ids = [row.id for row in txns]
    migrate("downgrade", "0014")
    with engine.begin() as conn:
        conn.execute(
            text("UPDATE purchase_orders SET po_number='ref-po-0' WHERE id=:id"), {"id": po_ids[1]}
        )
    output = migrate("upgrade", "head", False)
    assert "Duplicate purchase_orders.po_number" in output and all(
        str(uid) in output for uid in po_ids
    )
    with engine.begin() as conn:
        conn.execute(
            text("UPDATE purchase_orders SET po_number='REF-PO-1' WHERE id=:id"), {"id": po_ids[1]}
        )
        conn.execute(
            text("UPDATE stock_transactions SET grn_number='ref-grn-0' WHERE id=:id"),
            {"id": txn_ids[1]},
        )
    output = migrate("upgrade", "head", False)
    assert "Duplicate stock_transactions.grn_number" in output and all(
        str(uid) in output for uid in txn_ids
    )
    for value, message in [("", "Blank inward GRNs"), (" REF-GRN-1 ", "Untrimmed GRNs")]:
        with engine.begin() as conn:
            conn.execute(
                text("UPDATE stock_transactions SET grn_number=:value WHERE id=:id"),
                {"id": txn_ids[1], "value": value},
            )
        output = migrate("upgrade", "head", False)
        assert message in output and str(txn_ids[1]) in output
        with engine.connect() as conn:
            assert conn.scalar(text("SELECT version_num FROM alembic_version")) == "0014"
            assert conn.scalar(text("SELECT count(*) FROM stock_transactions")) == 2
    with engine.begin() as conn:
        conn.execute(
            text("UPDATE stock_transactions SET grn_number='REF-GRN-1' WHERE id=:id"),
            {"id": txn_ids[1]},
        )
    migrate("upgrade", "head")
