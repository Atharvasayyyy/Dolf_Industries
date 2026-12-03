"""Delegation decisions always use current database grants, never client payloads."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.entities import Profile, Role, RolePermission


def actor(db: Session, uid: UUID) -> tuple[Profile, Role, set[UUID]]:
    profile = db.get(Profile, uid)
    role = db.get(Role, profile.role_id) if profile else None
    if not profile or not profile.is_active or not role:
        raise AppError(403, "INACTIVE_USER", "An active staff account is required")
    grants = set(
        db.scalars(select(RolePermission.permission_id).where(RolePermission.role_id == role.id))
    )
    return profile, role, grants


def grantable(db: Session, uid: UUID, requested: set[UUID]) -> None:
    _, role, grants = actor(db, uid)
    if not role.is_system and not requested <= grants:
        raise AppError(
            403, "UNHELD_PERMISSION", "You may grant only permissions you currently hold"
        )


def assignable(db: Session, uid: UUID, target: Role) -> None:
    _, role, grants = actor(db, uid)
    if role.is_system:
        return
    if target.is_system:
        raise AppError(
            403, "SUPER_ADMIN_ONLY", "Only a Super Admin can manage Super Admin accounts"
        )
    target_grants = set(
        db.scalars(select(RolePermission.permission_id).where(RolePermission.role_id == target.id))
    )
    if not target_grants <= grants:
        raise AppError(
            403, "ROLE_TOO_POWERFUL", "This role has permissions you cannot assign or manage"
        )
