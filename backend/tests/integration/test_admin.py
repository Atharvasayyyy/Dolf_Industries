from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.deps.auth import Principal
from app.deps.db import get_db
from app.main import app
from app.models.entities import AuditLog, JobTag, Permission, Profile
from app.repositories import admin as repo
from app.schemas import admin as s
from app.services import admin as svc
from app.utils.filtering import today_india

pytestmark = pytest.mark.integration


def new_job(db: Session, number: str = "JOB-100") -> s.JobOut:
    customer = svc.save_customer(db, s.CustomerIn(name="Test Customer"))
    job = svc.save_job(db, s.JobCreate(job_number=number, customer_id=customer.id,
                                     delivery_date=today_india() - timedelta(days=1), po_value=Decimal("123456.78")))
    return svc.job_out(db, job)


def test_job_lifecycle_audit_and_uniqueness(db: Session, admin: Principal) -> None:
    job = new_job(db)
    with pytest.raises(IntegrityError), db.begin_nested():
        svc.save_job(db, s.JobCreate(job_number="job-100", customer_id=job.customer_id))
    edited = svc.save_job(db, s.JobIn(**{**job.model_dump(include=set(s.JobIn.model_fields)), "po_number": "PO-EDITED"}), job.id)
    assert edited.po_number == "PO-EDITED"
    assert svc.is_delayed(edited)
    tag = svc.save_tag(db, job.id, s.TagIn(tag_number="201A", quantity=Decimal("2.125"), item_rate=Decimal("19.99")))
    with pytest.raises(IntegrityError), db.begin_nested():
        svc.save_tag(db, job.id, s.TagIn(tag_number="201a", quantity=Decimal("1"), item_rate=Decimal("1")))
    for number in ("INV-1", "INV-2"):
        svc.save_invoice(db, job.id, s.InvoiceIn(invoice_number=number, invoice_date=today_india(), amount=Decimal("10.01")))
    assert len(repo.job_invoices(db, job.id)) == 2
    with pytest.raises(AppError) as error:
        svc.change_status(db, job.id, s.StatusIn(status="completed"), admin.profile.id)
    assert error.value.code == "DISPATCH_REQUIRED"
    dispatched = svc.dispatch(db, job.id)
    assert dispatched.status == "active"
    assert not svc.is_delayed(dispatched)
    svc.change_status(db, job.id, s.StatusIn(status="completed"), admin.profile.id)
    with pytest.raises(AppError) as error:
        svc.save_tag(db, job.id, s.TagIn(tag_number="NEW", quantity=Decimal("1"), item_rate=Decimal("0")))
    assert error.value.code == "JOB_READ_ONLY"
    svc.change_status(db, job.id, s.StatusIn(status="active", reopen=True), admin.profile.id)
    assert repo.get(db, JobTag, tag.id).quantity == Decimal("2.125")
    rows, _ = repo.list_audit(db, repo.ListParams(page=1, page_size=100, sort="created_at:desc", q=""), job_id=job.id)
    assert rows and all(row.actor_id == admin.profile.id for row in rows)
    assert any(row.action == "UPDATE" and row.before_data and row.after_data for row in rows)


@pytest.mark.parametrize("statement", ["UPDATE audit_logs SET action='BAD' WHERE id=:id", "DELETE FROM audit_logs WHERE id=:id", "TRUNCATE audit_logs"])
def test_audit_is_append_only(db: Session, admin: Principal, statement: str) -> None:
    log = db.scalar(select(AuditLog).where(AuditLog.actor_id == admin.profile.id))
    assert log
    with pytest.raises(SQLAlchemyError), db.begin_nested():
        db.execute(text(statement), {"id": log.id})


def test_override_reference_hook_and_customer_guard(db: Session, admin: Principal) -> None:
    job = new_job(db)
    with pytest.raises(AppError) as error:
        svc.delete_customer(db, job.customer_id)
    assert error.value.code == "CUSTOMER_REFERENCED"
    tag = svc.save_tag(db, job.id, s.TagIn(tag_number="201A", quantity=Decimal("1"), item_rate=Decimal("0")))
    def check(session: Session, uid: object) -> bool:
        return uid == tag.id
    svc.register_tag_reference_check(check)
    try:
        with pytest.raises(AppError) as error:
            svc.delete_tag(db, job.id, tag.id)
        assert error.value.code == "TAG_REFERENCED"
    finally:
        svc.tag_reference_checks.remove(check)
    result = svc.change_status(db, job.id, s.StatusIn(status="completed", override_reason="Customer collected directly"), admin.profile.id)
    assert result.dispatched_at is None and result.notes and "Customer collected directly" in result.notes


def test_role_safety_and_last_admin(db: Session, admin: Principal) -> None:
    with pytest.raises(AppError) as error:
        svc.save_role(db, s.RoleIn(name="Changed"), admin.profile.id, admin.role.id)
    assert error.value.code == "SYSTEM_ROLE"
    with pytest.raises(AppError):
        svc.delete_role(db, admin.role.id)
    with pytest.raises(AppError) as error:
        svc.update_user(db, admin.profile.id, s.UserUpdate(name="Admin", role_id=admin.role.id, is_active=False), admin)
    assert error.value.code == "LAST_ADMIN"
    role = svc.save_role(db, s.RoleIn(name=f"Accounts-{uuid4()}"), admin.profile.id)
    with pytest.raises(AppError) as error:
        svc.update_user(db, admin.profile.id, s.UserUpdate(name="Admin", role_id=role.id, is_active=True), admin)
    assert error.value.code == "OWN_ROLE"
    profile = Profile(id=uuid4(), name="Other", email=f"{uuid4()}@example.com", role_id=role.id)
    db.add(profile)
    db.flush()
    with pytest.raises(AppError) as error:
        svc.delete_role(db, role.id)
    assert error.value.code == "ROLE_ASSIGNED"


def test_api_rbac_and_inactive_user(db: Session, admin: Principal, monkeypatch: pytest.MonkeyPatch) -> None:
    from datetime import datetime, timezone
    permissions = db.scalars(select(Permission).where(Permission.module.in_(["jobs", "invoices", "accounts"]), Permission.action == "view")).all()
    role = svc.save_role(db, s.RoleIn(name=f"Accounts-{uuid4()}", permission_ids=[p.id for p in permissions]), admin.profile.id)
    profile = Profile(id=uuid4(), name="Accounts", email=f"{uuid4()}@example.com", role_id=role.id)
    db.add(profile)
    db.flush()
    monkeypatch.setattr(settings, "supabase_url", "https://test.supabase.co")
    monkeypatch.setattr(settings, "supabase_jwt_secret", "test-secret-with-at-least-thirty-two-bytes")
    token = jwt.encode({"sub": str(profile.id), "exp": datetime.now(timezone.utc) + timedelta(minutes=5), "aud": "authenticated", "iss": "https://test.supabase.co/auth/v1"}, settings.supabase_jwt_secret, algorithm="HS256")
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as client:
            headers = {"Authorization": f"Bearer {token}"}
            assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
            assert client.get("/api/v1/jobs", headers=headers).status_code == 200
            assert client.get("/api/v1/invoices", headers=headers).status_code == 200
            for path in ("/api/v1/users", "/api/v1/roles", "/api/v1/customers", "/api/v1/audit-logs", "/api/v1/dashboards/admin-overview"):
                assert client.get(path, headers=headers).status_code == 403
            assert client.post("/api/v1/jobs", headers=headers, json={}).status_code == 403
            profile.is_active = False
            db.flush()
            assert client.get("/api/v1/jobs", headers=headers).status_code == 403
            assert client.get("/api/v1/jobs").status_code == 401
    finally:
        app.dependency_overrides.clear()
