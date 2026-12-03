from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, text

from app.core.errors import AppError
from app.core.security import verify_token
from app.deps.db import DB
from app.models.entities import Permission, Profile, Role, RolePermission


@dataclass
class Principal:
    profile: Profile
    role: Role
    permissions: frozenset[str]


bearer = HTTPBearer(auto_error=False)


def current_user(
    db: DB,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    request: Request,
) -> Principal:
    if credentials is None:
        raise AppError(401, "AUTH_REQUIRED", "Please sign in")
    uid = verify_token(credentials.credentials)
    request.state.actor_id = uid
    request.state.audit_engine = db.get_bind().engine
    # SET LOCAL shares the request transaction with all downstream writes, pooler-safe.
    db.execute(text("SELECT set_config('app.current_user_id', :uid, true)"), {"uid": str(uid)})
    profile = db.get(Profile, uid)
    if profile is None or not profile.is_active:
        raise AppError(403, "INACTIVE_USER", "Your account is inactive or has no profile")
    role = db.get(Role, profile.role_id)
    if role is None:
        raise AppError(403, "NO_ROLE", "No role assigned")
    perms = db.scalars(
        select(Permission)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .where(RolePermission.role_id == role.id)
    ).all()
    return Principal(profile, role, frozenset(f"{p.module}.{p.action}" for p in perms))


User = Annotated[Principal, Depends(current_user)]
