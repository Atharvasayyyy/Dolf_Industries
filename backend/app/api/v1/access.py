from uuid import UUID

from fastapi import APIRouter, Depends

from app.deps.auth import User
from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.models.entities import Profile, Role
from app.repositories import admin as repo
from app.schemas import admin as s
from app.services import admin as svc
from app.utils.pagination import Params

router = APIRouter()


@router.get("/auth/me", response_model=s.Me, tags=["auth"])
def me(db: DB, user: User) -> s.Me:
    return svc.me(db, user)


@router.get(
    "/permissions",
    response_model=dict[str, list[s.PermissionOut]],
    dependencies=[Depends(permit("roles", "view"))],
    tags=["roles"],
)
def permissions(db: DB) -> dict[str, list[s.PermissionOut]]:
    grouped: dict[str, list[s.PermissionOut]] = {}
    for p in repo.permissions(db):
        grouped.setdefault(p.module, []).append(s.PermissionOut.model_validate(p))
    return grouped


@router.get(
    "/roles",
    response_model=s.Page[s.RoleOut],
    dependencies=[Depends(permit("roles", "view"))],
    tags=["roles"],
)
def roles(db: DB, p: Params) -> s.Page[s.RoleOut]:
    rows, total = repo.list_roles(db, p)
    return s.Page(items=svc.roles_out(db, rows), total=total, page=p.page, page_size=p.page_size)


@router.get(
    "/roles/{uid}",
    response_model=s.RoleOut,
    dependencies=[Depends(permit("roles", "view"))],
    tags=["roles"],
)
def role(uid: UUID, db: DB) -> s.RoleOut:
    return svc.role_out(db, repo.get(db, Role, uid))


@router.post(
    "/roles",
    response_model=s.RoleOut,
    status_code=201,
    dependencies=[Depends(permit("roles", "create"))],
    tags=["roles"],
)
def create_role(data: s.RoleIn, db: DB, user: User) -> s.RoleOut:
    return svc.save_role(db, data, user.profile.id)


@router.put(
    "/roles/{uid}",
    response_model=s.RoleOut,
    dependencies=[Depends(permit("roles", "edit"))],
    tags=["roles"],
)
def update_role(uid: UUID, data: s.RoleIn, db: DB, user: User) -> s.RoleOut:
    return svc.save_role(db, data, user.profile.id, uid)


@router.delete(
    "/roles/{uid}",
    response_model=s.Message,
    dependencies=[Depends(permit("roles", "delete"))],
    tags=["roles"],
)
def delete_role(uid: UUID, db: DB) -> s.Message:
    svc.delete_role(db, uid)
    return s.Message(message="Role deleted")


@router.get(
    "/users",
    response_model=s.Page[s.UserOut],
    dependencies=[Depends(permit("users", "view"))],
    tags=["users"],
)
def users(
    db: DB, p: Params, role_id: UUID | None = None, is_active: bool | None = None
) -> s.Page[s.UserOut]:
    rows, total = repo.list_users(db, p, role_id, is_active)
    return s.Page(items=svc.users_out(db, rows), total=total, page=p.page, page_size=p.page_size)


@router.get(
    "/users/assignable-roles",
    response_model=s.Page[s.RoleOut],
    dependencies=[Depends(permit("users", "view"))],
    tags=["users"],
)
def assignable_roles(db: DB, user: User, p: Params) -> s.Page[s.RoleOut]:
    rows, total = repo.paginate(
        db,
        svc.assignable_role_query(db, user).where(Role.name.ilike(f"%{p.q}%")),
        Role,
        p,
        {"name"},
    )
    return s.Page(items=svc.roles_out(db, rows), total=total, page=p.page, page_size=p.page_size)


@router.get(
    "/users/role-options",
    response_model=s.Page[s.RoleChoice],
    dependencies=[Depends(permit("users", "view"))],
    tags=["users"],
)
def staff_role_options(db: DB, p: Params) -> s.Page[s.RoleChoice]:
    from sqlalchemy import select

    rows, total = repo.paginate(
        db, select(Role).where(Role.name.ilike(f"%{p.q}%")), Role, p, {"name"}
    )
    return s.Page(
        items=[s.RoleChoice.model_validate(role) for role in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


@router.get(
    "/users/{uid}",
    response_model=s.UserOut,
    dependencies=[Depends(permit("users", "view"))],
    tags=["users"],
)
def user_detail(uid: UUID, db: DB) -> s.UserOut:
    return svc.users_out(db, [repo.get(db, Profile, uid)])[0]


@router.post(
    "/users",
    response_model=s.UserOut,
    status_code=201,
    dependencies=[Depends(permit("users", "create"))],
    tags=["users"],
)
def create_user(data: s.UserIn, db: DB, user: User) -> Profile:
    return svc.create_user(db, data, user.profile.id)


@router.put(
    "/users/{uid}",
    response_model=s.UserOut,
    dependencies=[Depends(permit("users", "edit"))],
    tags=["users"],
)
def update_user(uid: UUID, data: s.UserUpdate, db: DB, user: User) -> Profile:
    return svc.update_user(db, uid, data, user)


@router.post(
    "/users/{uid}/reset-password",
    response_model=s.Message,
    dependencies=[Depends(permit("users", "edit"))],
    tags=["users"],
)
def reset_password(uid: UUID, data: s.PasswordIn, db: DB, user: User) -> s.Message:
    svc.reset_password(db, uid, data, user.profile.id)
    return s.Message(message="Password updated")


@router.delete(
    "/users/{uid}",
    response_model=s.Message,
    dependencies=[Depends(permit("users", "delete"))],
    tags=["users"],
)
def delete_staff(uid: UUID, db: DB, user: User) -> s.Message:
    svc.delete_user(db, uid, user)
    return s.Message(message="Staff account removed")
