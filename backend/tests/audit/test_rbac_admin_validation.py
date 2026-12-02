from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models.entities import Permission
from tests.audit.test_rbac_security import client as client
from tests.audit.test_rbac_security import headers, staff


@pytest.mark.parametrize("name", ["", "   ", "x" * 201])
def test_invalid_role_names_are_rejected_with_field_errors(db, admin, client, name):
    response = client.post(
        "/api/v1/roles", headers=headers(admin.profile), json={"name": name, "permission_ids": []}
    )
    assert response.status_code == 422
    assert any(item["field"] == "name" for item in response.json()["error"]["details"])


def test_role_crud_exact_grants_duplicates_invalid_ids_and_assigned_count(db, admin, client):
    auth = headers(admin.profile)
    name = "CRUD-" + uuid4().hex
    view = db.scalar(
        select(Permission).where(Permission.module == "jobs", Permission.action == "view")
    )
    edit = db.scalar(
        select(Permission).where(Permission.module == "jobs", Permission.action == "edit")
    )
    response = client.post(
        "/api/v1/roles",
        headers=auth,
        json={"name": name, "permission_ids": [str(view.id), str(view.id)]},
    )
    assert response.status_code == 201
    target = response.json()
    assert target["permission_ids"] == [str(view.id)]
    duplicate = client.post(
        "/api/v1/roles", headers=auth, json={"name": name.lower(), "permission_ids": []}
    )
    assert duplicate.status_code == 409 and "name" in duplicate.json()["error"]["message"].lower()
    for ids in [[str(edit.id)], [str(view.id)], []]:
        result = client.put(
            "/api/v1/roles/" + target["id"],
            headers=auth,
            json={"name": name + "-renamed", "description": "Updated", "permission_ids": ids},
        )
        assert result.status_code == 200
        expected = set(ids) | ({str(view.id)} if str(edit.id) in ids else set())
        assert set(result.json()["permission_ids"]) == expected
        assert (
            set(client.get("/api/v1/roles/" + target["id"], headers=auth).json()["permission_ids"])
            == expected
        )
    invalid = client.put(
        "/api/v1/roles/" + target["id"],
        headers=auth,
        json={"name": name, "permission_ids": [str(uuid4())]},
    )
    assert invalid.status_code == 422
    assert client.delete("/api/v1/roles/" + target["id"], headers=auth).status_code == 200
    _, assigned = staff(db, admin, [])
    denied = client.delete("/api/v1/roles/" + str(assigned.id), headers=auth)
    assert denied.status_code == 409 and "1 assigned user" in denied.json()["error"]["message"]


@pytest.mark.parametrize(
    "statement",
    [
        "DELETE FROM profiles WHERE id=:id",
        "UPDATE profiles SET role_id=(SELECT id FROM roles WHERE NOT is_system LIMIT 1) WHERE id=:id",
        "TRUNCATE profiles CASCADE",
    ],
)
def test_database_also_blocks_last_admin_delete_demote_and_truncate(db, admin, statement):
    from sqlalchemy import text
    from sqlalchemy.exc import SQLAlchemyError

    staff(db, admin, [])
    with pytest.raises(SQLAlchemyError), db.begin_nested():
        db.execute(text(statement), {"id": admin.profile.id})


@pytest.mark.parametrize(
    "change,expected",
    [
        ({"email": "invalid-email"}, 422),
        ({"password": "short"}, 422),
        ({"role_id": str(uuid4())}, 404),
        ({"is_system": True}, 422),
        ({"is_active": False}, 422),
    ],
)
def test_staff_validation_rejects_invalid_or_protected_fields_before_auth_creation(
    db, admin, client, change, expected
):
    from sqlalchemy import text

    data = {
        "name": "Invalid staff",
        "email": uuid4().hex + "@rbac.example.com",
        "password": "Validation-only-long-password",
        "role_id": str(admin.role.id),
    } | change
    response = client.post("/api/v1/users", headers=headers(admin.profile), json=data)
    assert response.status_code == expected
    assert (
        db.scalar(
            text("SELECT count(*) FROM profiles WHERE email=:email"), {"email": data["email"]}
        )
        == 0
    )
    if db.scalar(text("SELECT to_regclass('auth.users') IS NOT NULL")):
        assert (
            db.scalar(
                text("SELECT count(*) FROM auth.users WHERE email=:email"), {"email": data["email"]}
            )
            == 0
        )


def test_staff_search_role_active_filters_and_pagination_use_real_records(db, admin, client):
    from app.models.entities import Profile

    prefix = "Staff search " + uuid4().hex
    _, assigned = staff(db, admin, [], prefix)
    for index in range(3):
        db.add(
            Profile(
                id=uuid4(),
                name=f"{prefix} {index}",
                email=uuid4().hex + "@rbac.example.com",
                role_id=assigned.id,
                is_active=index != 2,
            )
        )
    db.flush()
    auth = headers(admin.profile)
    query = {"q": prefix, "role_id": str(assigned.id), "page_size": 2, "page": 1}
    first = client.get("/api/v1/users", headers=auth, params=query)
    assert (
        first.status_code == 200 and first.json()["total"] == 4 and len(first.json()["items"]) == 2
    )
    second = client.get("/api/v1/users", headers=auth, params=query | {"page": 2}).json()
    assert len(second["items"]) == 2 and {r["id"] for r in first.json()["items"]}.isdisjoint(
        {r["id"] for r in second["items"]}
    )
    active = client.get("/api/v1/users", headers=auth, params=query | {"is_active": "false"}).json()
    assert active["total"] == 1 and not active["items"][0]["is_active"]


def test_new_catalogue_permissions_are_automatically_granted_to_system_role(db, admin):
    from app.models.entities import RolePermission

    item = Permission(module="audit_test_" + uuid4().hex, action="view")
    db.add(item)
    db.flush()
    assert (
        db.scalar(
            select(RolePermission.permission_id).where(
                RolePermission.role_id == admin.role.id, RolePermission.permission_id == item.id
            )
        )
        == item.id
    )
