"""Real GoTrue password flows and real FastAPI/Postgres; no Auth mocks."""

import json
import os
import secrets
import tempfile
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.core.config import settings
from app.main import app

pytestmark = pytest.mark.integration


def login(email, password):
    return httpx.post(
        f"{settings.supabase_url}/auth/v1/token?grant_type=password",
        headers={"apikey": os.environ["VITE_SUPABASE_ANON_KEY"]},
        json={"email": email, "password": password},
        timeout=20,
    )


@pytest.fixture
def live():
    if not os.getenv("VITE_SUPABASE_ANON_KEY") or settings.supabase_url != "http://127.0.0.1:15421":
        pytest.skip("Real Auth checks require the isolated rbac_runtime.py environment")
    credentials = json.loads(Path(tempfile.gettempdir(), "dolf-rbac-audit-admin.json").read_text())
    response = login(credentials["email"], credentials["password"])
    assert response.status_code == 200, (
        "Disposable bootstrap login failed (response intentionally withheld)"
    )
    with TestClient(app) as client:
        client.headers["Authorization"] = f"Bearer {response.json()['access_token']}"
        me = client.get("/api/v1/auth/me")
        assert me.status_code == 200
        catalogue = client.get("/api/v1/permissions").json()
        permissions = {
            f"{p['module']}.{p['action']}": p["id"] for values in catalogue.values() for p in values
        }
        yield client, permissions, me.json()


def role(client, permissions, codes, name="Audit staff"):
    response = client.post(
        "/api/v1/roles",
        json={
            "name": f"{name}-{uuid4().hex[:10]}",
            "permission_ids": [permissions[c] for c in codes],
        },
    )
    assert response.status_code == 201
    return response.json()


def create_staff(client, role_id, name="Audit staff"):
    password = secrets.token_urlsafe(24)
    email = f"audit-{uuid4().hex}@rbac.example.com"
    response = client.post(
        "/api/v1/users",
        json={"name": name, "email": email, "password": password, "role_id": role_id},
    )
    assert response.status_code == 201, (
        "Staff creation failed (credential-bearing request intentionally withheld)"
    )
    return response.json(), email, password


def test_real_staff_login_live_role_deactivation_and_password_reset(live):
    client, permissions, admin = live
    assigned = role(
        client, permissions, ["jobs.view", "invoices.view", "accounts.view", "accounts.export"]
    )
    user, email, password = create_staff(client, assigned["id"])
    response = login(email, password)
    assert response.status_code == 200
    auth = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert client.get("/api/v1/auth/me", headers=auth).json()["role"]["id"] == assigned["id"]
    assert client.get("/api/v1/stores/stock", headers=auth).status_code == 403
    assert client.post("/api/v1/jobs", headers=auth, json={}).status_code == 403
    changed = client.put(
        f"/api/v1/roles/{assigned['id']}",
        json={
            "name": assigned["name"],
            "permission_ids": [
                permissions["jobs.view"],
                permissions["jobs.create"],
                permissions["accounts.view"],
                permissions["accounts.export"],
            ],
        },
    )
    assert changed.status_code == 200
    assert "jobs.create" in client.get("/api/v1/auth/me", headers=auth).json()["permissions"]
    assert client.get("/api/v1/invoices", headers=auth).status_code == 403
    empty = role(client, permissions, [])
    assert (
        client.put(
            f"/api/v1/users/{user['id']}",
            json={"name": user["name"], "role_id": empty["id"], "is_active": True},
        ).status_code
        == 200
    )
    assert client.get("/api/v1/jobs", headers=auth).status_code == 403
    assert (
        client.put(
            f"/api/v1/users/{user['id']}",
            json={"name": user["name"], "role_id": assigned["id"], "is_active": False},
        ).status_code
        == 200
    )
    assert client.get("/api/v1/auth/me", headers=auth).status_code == 403
    assert (
        client.put(
            f"/api/v1/users/{user['id']}",
            json={"name": user["name"], "role_id": assigned["id"], "is_active": True},
        ).status_code
        == 200
    )
    replacement = secrets.token_urlsafe(24)
    assert (
        client.post(
            f"/api/v1/users/{user['id']}/reset-password", json={"password": replacement}
        ).status_code
        == 200
    )
    assert login(email, password).status_code in (400, 401)
    assert login(email, replacement).status_code == 200
    duplicate = client.post(
        "/api/v1/users",
        json={
            "name": "Duplicate",
            "email": email.upper(),
            "password": replacement,
            "role_id": assigned["id"],
        },
    )
    assert duplicate.status_code == 409
    engine = create_engine(os.environ["TEST_DATABASE_URL"])
    with engine.connect() as db:
        events = (
            db.execute(
                text(
                    "SELECT action,actor_id,before_data,after_data FROM audit_logs WHERE record_id=:id ORDER BY created_at"
                ),
                {"id": user["id"]},
            )
            .mappings()
            .all()
        )
        assert any(
            e["action"] == "USER_CREATED" and str(e["actor_id"]) == admin["id"] and e["after_data"]
            for e in events
        )
        assert any(
            e["action"] == "PASSWORD_RESET"
            and str(e["actor_id"]) == admin["id"]
            and e["before_data"]
            and e["after_data"]
            for e in events
        )
        serialized = json.dumps([dict(e) for e in events], default=str)
        assert password not in serialized and replacement not in serialized
    engine.dispose()


def test_auth_and_profile_creation_are_one_transaction_on_provision_failure(live):
    client, permissions, _ = live
    assigned = role(client, permissions, [])
    email = f"atomic-{uuid4().hex}@rbac.example.com"
    name = f"Fail atomic {uuid4().hex}"
    engine = create_engine(os.environ["TEST_DATABASE_URL"])
    with engine.begin() as db:
        db.execute(
            text("""CREATE FUNCTION public.audit_fail_staff_profile() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
          IF NEW.name LIKE 'Fail atomic %' THEN RAISE EXCEPTION 'Injected profile failure'; END IF; RETURN NEW; END $$;
          CREATE TRIGGER audit_fail_staff_profile BEFORE INSERT ON profiles FOR EACH ROW EXECUTE FUNCTION public.audit_fail_staff_profile();""")
        )
    try:
        response = client.post(
            "/api/v1/users",
            json={
                "name": name,
                "email": email,
                "password": secrets.token_urlsafe(24),
                "role_id": assigned["id"],
            },
        )
        assert response.status_code == 409
        with engine.connect() as db:
            assert (
                db.scalar(
                    text("SELECT count(*) FROM auth.users WHERE email=:email"), {"email": email}
                )
                == 0
            )
            assert (
                db.scalar(
                    text("SELECT count(*) FROM profiles WHERE email=:email"), {"email": email}
                )
                == 0
            )
    finally:
        with engine.begin() as db:
            db.execute(
                text(
                    "DROP TRIGGER audit_fail_staff_profile ON profiles; DROP FUNCTION public.audit_fail_staff_profile()"
                )
            )
        engine.dispose()


def test_real_role_manager_cannot_touch_super_admin_or_create_privileged_staff(live):
    client, permissions, admin = live
    assigned = role(
        client,
        permissions,
        ["roles.view", "roles.edit", "users.view", "users.create", "users.edit"],
        "Role Manager",
    )
    manager, email, password = create_staff(client, assigned["id"], "Audit Role Manager")
    response = login(email, password)
    assert response.status_code == 200
    auth = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert (
        client.post(
            f"/api/v1/users/{admin['id']}/reset-password",
            headers=auth,
            json={"password": secrets.token_urlsafe(24)},
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/v1/users/{admin['id']}",
            headers=auth,
            json={"name": admin["name"], "role_id": admin["role_id"], "is_active": False},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/users",
            headers=auth,
            json={
                "name": "Forbidden",
                "email": f"blocked-{uuid4().hex}@rbac.example.com",
                "password": secrets.token_urlsafe(24),
                "role_id": admin["role_id"],
            },
        ).status_code
        == 403
    )
    choices = client.get("/api/v1/users/assignable-roles", headers=auth)
    assert choices.status_code == 200 and all(not item["is_system"] for item in choices.json()["items"])
    assert (
        client.put(
            f"/api/v1/roles/{assigned['id']}",
            headers=auth,
            json={"name": assigned["name"], "permission_ids": assigned["permission_ids"]},
        ).status_code
        == 403
    )
    engine = create_engine(os.environ["TEST_DATABASE_URL"])
    with engine.connect() as db:
        denials = (
            db.execute(
                text(
                    "SELECT actor_id,before_data,after_data FROM audit_logs WHERE actor_id=:id AND action='RBAC_DENIED'"
                ),
                {"id": manager["id"]},
            )
            .mappings()
            .all()
        )
        assert len(denials) >= 4 and all(
            event["before_data"] and event["after_data"] for event in denials
        )
        assert password not in json.dumps([dict(event) for event in denials], default=str)
    engine.dispose()
