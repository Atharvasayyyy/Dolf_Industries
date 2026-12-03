"""Executable Phase A findings, retained as regression tests after fixes."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.deps.db import get_db
from app.main import app
from app.models.entities import Permission, Profile, Role
from app.schemas.admin import RoleIn, UserUpdate
from app.services import admin as svc

pytestmark = pytest.mark.integration


@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "http://127.0.0.1:15421")
    monkeypatch.setattr(
        settings,
        "supabase_jwt_secret",
        "audit-only-signing-key-never-used-outside-disposable-tests",
    )

    def request_db():
        # Match production's per-request rollback while retaining the test-owned
        # outer transaction. Expected 409 conflicts must not poison later requests.
        with db.begin_nested():
            yield db

    app.dependency_overrides[get_db] = request_db
    with TestClient(app) as value:
        yield value
    app.dependency_overrides.clear()


def headers(profile):
    token = jwt.encode(
        {
            "sub": str(profile.id),
            "aud": "authenticated",
            "iss": f"{settings.supabase_url}/auth/v1",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        settings.supabase_jwt_secret,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def permission(db, code):
    module, action = code.split(".")
    return db.scalar(
        select(Permission).where(Permission.module == module, Permission.action == action)
    )


def staff(db, admin, codes, name="Audit role"):
    role = svc.save_role(
        db,
        RoleIn(name=f"{name}-{uuid4()}", permission_ids=[permission(db, c).id for c in codes]),
        admin.profile.id,
    )
    profile = Profile(id=uuid4(), name=name, email=f"{uuid4()}@example.test", role_id=role.id)
    db.add(profile)
    db.flush()
    return profile, role


def test_catalogue_has_all_required_module_actions(db):
    required = {
        f"{m}.{a}"
        for m in [
            "jobs",
            "customers",
            "invoices",
            "procurement",
            "stores",
            "production",
            "quality",
            "accounts",
            "dashboard",
            "attachments",
            "users",
            "roles",
            "audit",
        ]
        for a in ["view", "create", "edit", "delete", "approve", "export"]
    }
    actual = {f"{p.module}.{p.action}" for p in db.scalars(select(Permission))}
    assert required <= actual
    system = db.scalar(select(Role).where(Role.is_system))
    assert len(svc.role_out(db, system).permission_ids) == len(actual)


def test_role_names_are_case_insensitive(db, admin):
    name = f"Accounts-{uuid4()}"
    svc.save_role(db, RoleIn(name=name), admin.profile.id)
    with pytest.raises(SQLAlchemyError), db.begin_nested():
        db.add(Role(name=name.lower()))
        db.flush()


@pytest.mark.parametrize(
    "statement",
    [
        "DELETE FROM roles WHERE id=:id",
        "UPDATE roles SET name='Renamed' WHERE id=:id",
        "UPDATE roles SET is_system=false WHERE id=:id",
        "DELETE FROM role_permissions WHERE role_id=:id",
        "UPDATE role_permissions SET role_id=(SELECT id FROM roles WHERE NOT is_system LIMIT 1) WHERE role_id=:id",
    ],
)
def test_system_role_is_locked_by_database(db, admin, statement):
    svc.save_role(db, RoleIn(name=f"Custom-{uuid4()}"), admin.profile.id)
    with pytest.raises(SQLAlchemyError), db.begin_nested():
        db.execute(text(statement), {"id": admin.role.id})


def test_last_active_admin_is_protected_by_database(db, admin):
    with pytest.raises(SQLAlchemyError), db.begin_nested():
        db.execute(
            text("UPDATE profiles SET is_active=false WHERE id=:id"), {"id": admin.profile.id}
        )


def test_higher_action_implies_view(db, admin, client):
    response = client.post(
        "/api/v1/roles",
        headers=headers(admin.profile),
        json={
            "name": f"Editing-{uuid4()}",
            "permission_ids": [str(permission(db, "jobs.edit").id)],
        },
    )
    assert response.status_code == 201
    assert str(permission(db, "jobs.view").id) in response.json()["permission_ids"]


@pytest.mark.parametrize(
    "attempt", ["grant_unheld", "edit_own", "assign_system", "deactivate_self"]
)
def test_delegated_manager_cannot_escalate(db, admin, client, attempt):
    manager, role = staff(
        db,
        admin,
        ["roles.view", "roles.edit", "users.view", "users.create", "users.edit"],
        "Role manager",
    )
    other, other_role = staff(db, admin, [], "Other role")
    auth = headers(manager)
    if attempt == "grant_unheld":
        response = client.put(
            f"/api/v1/roles/{other_role.id}",
            headers=auth,
            json={
                "name": other_role.name,
                "permission_ids": [str(permission(db, "audit.view").id)],
            },
        )
    elif attempt == "edit_own":
        response = client.put(
            f"/api/v1/roles/{role.id}",
            headers=auth,
            json={"name": role.name, "permission_ids": [str(x) for x in role.permission_ids]},
        )
    elif attempt == "assign_system":
        response = client.put(
            f"/api/v1/users/{other.id}",
            headers=auth,
            json={"name": other.name, "role_id": str(admin.role.id), "is_active": True},
        )
    else:
        response = client.put(
            f"/api/v1/users/{manager.id}",
            headers=auth,
            json={"name": manager.name, "role_id": str(role.id), "is_active": False},
        )
    assert response.status_code in (403, 409), (attempt, response.status_code)


def test_permissions_and_role_changes_take_effect_on_next_request(db, admin, client):
    profile, role = staff(db, admin, ["jobs.view"])
    auth = headers(profile)
    assert client.get("/api/v1/jobs", headers=auth).status_code == 200
    response = client.put(
        f"/api/v1/roles/{role.id}",
        headers=headers(admin.profile),
        json={"name": role.name, "permission_ids": []},
    )
    assert response.status_code == 200
    assert client.get("/api/v1/jobs", headers=auth).status_code == 403
    response = client.put(
        f"/api/v1/roles/{role.id}",
        headers=headers(admin.profile),
        json={"name": role.name, "permission_ids": [str(permission(db, "jobs.view").id)]},
    )
    assert response.status_code == 200
    assert client.get("/api/v1/jobs", headers=auth).status_code == 200
    empty, empty_role = staff(db, admin, [])
    svc.update_user(
        db, profile.id, UserUpdate(name=profile.name, role_id=empty_role.id, is_active=True), admin
    )
    assert client.get("/api/v1/jobs", headers=auth).status_code == 403
    svc.update_user(
        db, profile.id, UserUpdate(name=profile.name, role_id=role.id, is_active=False), admin
    )
    assert client.get("/api/v1/auth/me", headers=auth).status_code == 403


def test_protected_role_payload_fields_are_rejected(db, admin, client):
    response = client.post(
        "/api/v1/roles", headers=headers(admin.profile), json={"name": "Attempt", "is_system": True}
    )
    assert response.status_code == 422


def test_rbac_tables_are_read_only_for_authenticated_and_own_profile_only(db, admin):
    viewer, _ = staff(db, admin, [])
    with db.begin_nested():
        db.execute(text("SELECT set_config('app.current_user_id','',true)"))
        db.execute(
            text("SELECT set_config('request.jwt.claim.sub',:id,true)"), {"id": str(viewer.id)}
        )
        db.execute(text("SET LOCAL ROLE authenticated"))
        assert (
            db.scalar(text("SELECT count(*) FROM profiles WHERE id<>:id"), {"id": viewer.id}) == 0
        )
        assert db.scalar(text("SELECT count(*) FROM profiles WHERE id=:id"), {"id": viewer.id}) == 0
        for table in ["roles", "role_permissions", "permissions", "profiles", "audit_logs"]:
            assert not db.scalar(
                text("SELECT has_table_privilege(current_user,:table,'INSERT,UPDATE,DELETE')"),
                {"table": table},
            )


def test_anonymous_permission_check_ignores_forged_app_identity(db, admin):
    with db.begin_nested():
        db.execute(text("SET LOCAL ROLE authenticated"))
        db.execute(
            text("SELECT set_config('app.current_user_id',:id,true)"), {"id": str(admin.profile.id)}
        )
        db.execute(text("SELECT set_config('request.jwt.claim.sub','',true)"))
        assert not db.scalar(text("SELECT has_permission('roles','view')"))


def test_jobs_export_does_not_leak_the_invoice_ledger(db, admin, client):
    from app.schemas.admin import CustomerIn, InvoiceIn, JobCreate
    from app.utils.filtering import today_india

    customer = svc.save_customer(db, CustomerIn(name="Export isolation client"))
    job = svc.save_job(
        db, JobCreate(customer_id=customer.id, job_number=f"LEAK-{uuid4()}", po_value="1000.00")
    )
    svc.save_invoice(
        db,
        job.id,
        InvoiceIn(invoice_number=f"PRIVATE-{uuid4()}", invoice_date=today_india(), amount="123.45"),
    )
    viewer, _ = staff(db, admin, ["jobs.view", "jobs.export"])
    detail = client.get(f"/api/v1/jobs/{job.id}", headers=headers(viewer))
    assert detail.status_code == 200 and detail.json()["invoices"] == []
    response = client.get("/api/v1/exports/jobs", headers=headers(viewer))
    assert response.status_code == 200
    assert "invoiced_total" not in response.text and "123.45" not in response.text
    search = client.get("/api/v1/search", params={"q": job.job_number}, headers=headers(viewer))
    assert search.status_code == 200
    assert search.json()["items"] and set(search.json()["items"][0]) == {"id", "job_number", "po_number", "customer_name"}


def test_custom_untrusted_sql_role_cannot_forge_server_identity(db, admin):
    name = "rbac_untrusted_" + uuid4().hex[:12]
    db.execute(text(f"CREATE ROLE {name} NOLOGIN"))
    db.execute(text(f"GRANT {name} TO CURRENT_USER"))
    db.execute(text(f"GRANT USAGE ON SCHEMA public TO {name}"))
    db.execute(text(f"GRANT EXECUTE ON FUNCTION current_app_user(),has_permission(text,text) TO {name}"))
    db.execute(
        text("SELECT set_config('app.current_user_id',:id,true)"), {"id": str(admin.profile.id)}
    )
    db.execute(text("SELECT set_config('request.jwt.claim.sub','',true)"))
    db.execute(text("SELECT set_config('request.jwt.claims','',true)"))
    try:
        db.execute(text(f"SET LOCAL ROLE {name}"))
        assert not db.scalar(text("SELECT has_permission('roles','view')"))
    finally:
        db.execute(text("RESET ROLE"))
