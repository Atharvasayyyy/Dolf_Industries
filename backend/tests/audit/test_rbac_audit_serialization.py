from datetime import date
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import select

from app.models.entities import AuditLog
from app.services.admin import audit


def test_audit_diff_serializes_database_values_without_losing_actor(db, admin):
    target = uuid4()
    audit(
        db,
        "roles",
        target,
        "AUDIT_TYPES",
        admin.profile.id,
        {"date": date(2026, 12, 2), "id": target, "value": Decimal("12.30")},
        {"date": date(2026, 12, 3)},
    )
    row = db.scalar(select(AuditLog).where(AuditLog.record_id == target))
    assert row.actor_id == admin.profile.id
    assert row.before_data["date"] == "2026-12-02"
    assert row.before_data["id"] == str(target)
    assert row.after_data["date"] == "2026-12-03"
