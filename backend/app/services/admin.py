from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi.encoders import jsonable_encoder
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import auth_admin
from app.deps.auth import Principal
from app.models.entities import (
    AuditLog,
    Customer,
    Invoice,
    Job,
    JobTag,
    Permission,
    Profile,
    Role,
    RolePermission,
)
from app.models.phase2 import ProductionPlan
from app.repositories import admin as repo
from app.schemas import admin as s
from app.services import rbac
from app.utils.filtering import month_range, today_india


def audit(
    db: Session,
    table: str,
    uid: UUID,
    action: str,
    actor: UUID,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
    job_id: UUID | None = None,
) -> None:
    db.add(
        AuditLog(
            table_name=table,
            record_id=uid,
            actor_id=actor,
            action=action,
            before_data=jsonable_encoder(before),
            after_data=jsonable_encoder(after),
            job_id=job_id,
        )
    )
    db.flush()


def role_out(db: Session, role: Role) -> s.RoleOut:
    result = s.RoleOut.model_validate(role)
    result.permission_ids = repo.role_permission_ids(db, role.id)
    result.assigned_user_count = (
        db.scalar(select(func.count()).select_from(Profile).where(Profile.role_id == role.id)) or 0
    )
    return result


def me(db: Session, user: Principal) -> s.Me:
    return s.Me(
        **s.UserOut.model_validate(user.profile).model_dump(),
        role=role_out(db, user.role),
        permissions=sorted(user.permissions),
    )


def save_role(db: Session, data: s.RoleIn, actor: UUID, uid: UUID | None = None) -> s.RoleOut:
    db.execute(
        text("SELECT set_config('app.current_user_id', :actor, true)"), {"actor": str(actor)}
    )
    role = (
        repo.get(db, Role, uid, lock=True)
        if uid
        else Role(name=data.name, description=data.description)
    )
    if role.is_system:
        raise AppError(409, "SYSTEM_ROLE", "Super Admin is locked")
    profile, _, _ = rbac.actor(db, actor)
    if uid == profile.role_id:
        raise AppError(403, "OWN_ROLE", "You cannot edit your own role")
    ids = set(data.permission_ids)
    valid = set(db.scalars(select(Permission.id).where(Permission.id.in_(ids))))
    if ids != valid:
        raise AppError(422, "INVALID_PERMISSION", "Unknown permission id")
    modules = set(
        db.scalars(
            select(Permission.module).where(Permission.id.in_(ids), Permission.action != "view")
        )
    )
    ids.update(
        db.scalars(
            select(Permission.id).where(Permission.module.in_(modules), Permission.action == "view")
        )
    )
    rbac.grantable(db, actor, ids)
    before = [str(x) for x in repo.role_permission_ids(db, role.id)] if uid else []
    role.name, role.description = data.name, data.description
    db.add(role)
    db.flush()
    db.execute(delete(RolePermission).where(RolePermission.role_id == role.id))
    db.add_all([RolePermission(role_id=role.id, permission_id=p) for p in ids])
    db.flush()
    audit(
        db,
        "roles",
        role.id,
        "ROLE_PERMISSIONS_CHANGED",
        actor,
        {"permission_ids": before},
        {"permission_ids": sorted(str(x) for x in ids)},
    )
    return role_out(db, role)


def delete_role(db: Session, uid: UUID) -> None:
    role = repo.get(db, Role, uid, lock=True)
    if role.is_system:
        raise AppError(409, "SYSTEM_ROLE", "Super Admin is locked")
    count = db.scalar(select(func.count()).select_from(Profile).where(Profile.role_id == uid)) or 0
    if count:
        raise AppError(
            409,
            "ROLE_ASSIGNED",
            f"This role still has {count} assigned user(s). Reassign them before deleting the role.",
        )
    db.execute(delete(RolePermission).where(RolePermission.role_id == uid))
    db.delete(role)
    db.flush()


def create_user(db: Session, data: s.UserIn, actor: UUID | None = None) -> Profile:
    # Auth's INSERT trigger validates the role FK in the same transaction. Do not
    # hold an API-side row lock while waiting for that separate Auth transaction.
    target_role = repo.get(db, Role, data.role_id)
    if actor is not None:
        rbac.assignable(db, actor, target_role)
    email = str(data.email).lower()
    if db.scalar(select(Profile.id).where(func.lower(Profile.email) == email)):
        raise AppError(
            409,
            "EMAIL_EXISTS",
            "A staff account already uses this email",
            [{"field": "email", "message": "Email already exists"}],
        )
    if not db.scalar(
        text("SELECT to_regprocedure('public.provision_staff_profile()') IS NOT NULL")
    ):
        raise AppError(
            503,
            "ATOMIC_AUTH_REQUIRED",
            "Apply the staff provisioning migration to the same Supabase database used by Auth",
        )
    client = auth_admin()
    try:
        result = client.auth.admin.create_user(
            {
                "email": email,
                "password": data.password,
                "email_confirm": True,
                "app_metadata": {
                    "dolf_staff": {
                        "name": data.name,
                        "role_id": str(data.role_id),
                        "actor_id": str(actor) if actor else None,
                    }
                },
            }
        )
    except Exception:
        raise AppError(
            409, "AUTH_CREATE_FAILED", "Unable to create Auth user; check email and password policy"
        ) from None
    if result.user is None:
        raise AppError(502, "AUTH_CREATE_FAILED", "Auth did not return a user")
    uid = UUID(result.user.id)
    profile = db.get(Profile, uid)
    if profile is None:
        raise AppError(502, "AUTH_PROFILE_MISSING", "Auth did not provision the staff profile")
    return profile


def update_user(db: Session, uid: UUID, data: s.UserUpdate, user: Principal) -> Profile:
    # Serialize all admin-count-changing writes before reading the count.
    db.execute(text("SELECT pg_advisory_xact_lock(7719041)"))
    profile = repo.get(db, Profile, uid, lock=True)
    old_role = repo.get(db, Role, profile.role_id)
    new_role = repo.get(db, Role, data.role_id, lock=True)
    rbac.assignable(db, user.profile.id, old_role)
    rbac.assignable(db, user.profile.id, new_role)
    if uid == user.profile.id and data.role_id != profile.role_id:
        raise AppError(409, "OWN_ROLE", "You cannot change your own role")
    if old_role.is_system and profile.is_active and (not data.is_active or not new_role.is_system):
        count = (
            db.scalar(
                select(func.count())
                .select_from(Profile)
                .join(Role)
                .where(Role.is_system, Profile.is_active)
            )
            or 0
        )
        if count <= 1:
            raise AppError(
                409, "LAST_ADMIN", "The last active Super Admin cannot be deactivated or demoted"
            )
    if uid == user.profile.id and not data.is_active:
        raise AppError(409, "OWN_ACCOUNT", "You cannot deactivate your own account")
    before = {"name": profile.name, "role_id": str(profile.role_id), "is_active": profile.is_active}
    was_active = profile.is_active
    old_role_id = profile.role_id
    profile.name, profile.role_id, profile.is_active = data.name, data.role_id, data.is_active
    db.flush()
    after = {"name": profile.name, "role_id": str(profile.role_id), "is_active": profile.is_active}
    event = (
        "USER_ROLE_CHANGED"
        if old_role_id != profile.role_id
        else ("USER_ACTIVATED" if profile.is_active else "USER_DEACTIVATED")
        if was_active != profile.is_active
        else "USER_UPDATED"
    )
    audit(db, "profiles", uid, event, user.profile.id, before, after)
    return profile


def reset_password(db: Session, uid: UUID, data: s.PasswordIn, actor: UUID) -> None:
    target = repo.get(db, Profile, uid)
    rbac.assignable(db, actor, repo.get(db, Role, target.role_id))
    if uid == actor:
        raise AppError(409, "OWN_ACCOUNT", "Use My profile to change your own password")
    try:
        auth_admin().auth.admin.update_user_by_id(str(uid), {"password": data.password})
    except Exception:
        raise AppError(
            502, "PASSWORD_RESET_FAILED", "Auth could not update this password"
        ) from None
    audit(
        db,
        "profiles",
        uid,
        "PASSWORD_RESET",
        actor,
        {"password_reset": False},
        {"password_reset": True},
    )


def assignable_roles(db: Session, user: Principal) -> list[s.RoleOut]:
    result = []
    for role in db.scalars(select(Role).order_by(Role.name)):
        try:
            rbac.assignable(db, user.profile.id, role)
        except AppError:
            continue
        result.append(role_out(db, role))
    return result


def users_out(db: Session, rows: list[Profile]) -> list[s.UserOut]:
    roles = {role.id: role for role in db.scalars(select(Role))}
    active_admins = set(
        db.scalars(select(Profile.id).join(Role).where(Role.is_system, Profile.is_active))
    )
    return [
        s.UserOut.model_validate(row).model_copy(
            update={
                "role_name": roles[row.role_id].name,
                "is_super_admin": roles[row.role_id].is_system,
                "is_last_active_super_admin": row.id in active_admins and len(active_admins) == 1,
            }
        )
        for row in rows
    ]


def delete_user(db: Session, uid: UUID, user: Principal) -> None:
    profile = repo.get(db, Profile, uid)
    role = repo.get(db, Role, profile.role_id)
    rbac.assignable(db, user.profile.id, role)
    if (
        role.is_system
        and profile.is_active
        and (
            db.scalar(
                select(func.count())
                .select_from(Profile)
                .join(Role)
                .where(Role.is_system, Profile.is_active)
            )
            or 0
        )
        <= 1
    ):
        raise AppError(409, "LAST_ADMIN", "The last active Super Admin cannot be removed")
    if uid == user.profile.id:
        raise AppError(409, "OWN_ACCOUNT", "You cannot delete your own account")
    before = {
        "name": profile.name,
        "email": profile.email,
        "role_id": str(profile.role_id),
        "is_active": profile.is_active,
    }
    try:
        auth = auth_admin().auth.admin
        auth.update_user_by_id(
            str(uid), {"app_metadata": {"dolf_delete_actor": str(user.profile.id)}}
        )
        auth.delete_user(str(uid))
    except Exception:
        raise AppError(
            409,
            "STAFF_REFERENCED",
            "This account cannot be removed. Deactivate it instead if it has business records.",
        ) from None
    audit(db, "profiles", uid, "USER_DELETED", user.profile.id, before, {"deleted": True})


def save_customer(db: Session, data: s.CustomerIn, uid: UUID | None = None) -> Customer:
    row = repo.get(db, Customer, uid, lock=True) if uid else Customer()
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    db.add(row)
    db.flush()
    return row


def delete_customer(db: Session, uid: UUID) -> None:
    row = repo.get(db, Customer, uid, lock=True)
    if db.scalar(select(Job.id).where(Job.customer_id == uid).limit(1)):
        raise AppError(409, "CUSTOMER_REFERENCED", "Customer is referenced by a job")
    row.is_deleted = True
    db.flush()


def is_delayed(job: Job) -> bool:
    return bool(
        job.delivery_date
        and job.delivery_date < today_india()
        and job.status not in {"completed", "cancelled"}
        and job.dispatched_at is None
    )


def job_out(db: Session, job: Job) -> s.JobOut:
    fields = {field: getattr(job, field) for field in s.JobIn.model_fields}
    customer = db.get(Customer, job.customer_id)
    return s.JobOut(
        **fields,
        id=job.id,
        created_at=job.created_at,
        updated_at=job.updated_at,
        status=job.status,
        dispatched_at=job.dispatched_at,
        delayed=is_delayed(job),
        customer_name=customer.name if customer else "",
    )


def job_detail(db: Session, uid: UUID, user: Principal) -> s.JobDetail:
    job = repo.get(db, Job, uid)
    invoices = repo.job_invoices(db, uid) if "invoices.view" in user.permissions else []
    return s.JobDetail(
        **job_out(db, job).model_dump(),
        tags=[s.TagOut.model_validate(t) for t in repo.tags(db, uid)],
        invoices=[s.InvoiceOut.model_validate(i) for i in invoices],
    )


def editable(db: Session, uid: UUID) -> Job:
    from app.services.job_rules import writable_job
    return writable_job(db,uid,'job')


def save_job(db: Session, data: s.JobIn, uid: UUID | None = None) -> Job:
    repo.get(db, Customer, data.customer_id, lock=True)
    job = editable(db, uid) if uid else Job()
    if uid is not None and not data.job_number:
        raise AppError(422, "JOB_NUMBER_REQUIRED", "Job number is required when editing a job")
    if uid is None and not data.job_number:
        existing = db.scalars(select(Job.job_number)).all()
        numeric = [int(value) for value in existing if str(value).isdigit()]
        data = data.model_copy(update={"job_number": str(max(numeric, default=0) + 1)})
    for key, value in data.model_dump(exclude={"tags"}).items():
        setattr(job, key, value)
    db.add(job)
    db.flush()
    if isinstance(data, s.JobCreate):
        for tag in data.tags:
            db.add(JobTag(job_id=job.id, **tag.model_dump()))
        db.flush()
    return job


def change_status(db: Session, uid: UUID, data: s.StatusIn, actor: UUID) -> Job:
    job = repo.get(db, Job, uid, lock=True)
    if job.status in {"completed", "cancelled"}:
        if not data.reopen or data.status not in {"active", "hold"}:
            raise AppError(409, "REOPEN_REQUIRED", "Use an explicit reopen to active or hold")
    elif data.reopen:
        raise AppError(409, "NOT_CLOSED", "Only closed jobs can be reopened")
    if data.status == "completed" and job.dispatched_at is None:
        if not data.override_reason:
            raise AppError(
                409, "DISPATCH_REQUIRED", "Dispatch before completion, or supply an override reason"
            )
        job.notes = (job.notes or "") + f"\nCompletion override: {data.override_reason}"
        audit(
            db,
            "jobs",
            job.id,
            "COMPLETION_OVERRIDE",
            actor,
            after={"reason": data.override_reason},
            job_id=job.id,
        )
    old = job.status
    job.status = data.status
    db.flush()
    audit(
        db,
        "jobs",
        job.id,
        "JOB_REOPENED" if data.reopen else "STATUS_CHANGED",
        actor,
        {"status": old},
        {"status": data.status},
        job_id=job.id,
    )
    return job


def dispatch(db: Session, uid: UUID) -> Job:
    job = editable(db, uid)
    if job.dispatched_at is not None:
        raise AppError(409, "ALREADY_DISPATCHED", "Job has already been dispatched")
    job.dispatched_at = datetime.now(UTC)
    db.flush()
    return job


# Phase 2 modules register database-backed reference checks at startup.
TagReferenceCheck = Callable[[Session, UUID], bool]
tag_reference_checks: list[TagReferenceCheck] = []


def register_tag_reference_check(check: TagReferenceCheck) -> None:
    tag_reference_checks.append(check)


def save_tag(db: Session, job_id: UUID, data: s.TagIn, uid: UUID | None = None) -> JobTag:
    editable(db, job_id)
    row = repo.get(db, JobTag, uid, lock=True) if uid else JobTag(job_id=job_id)
    if row.job_id != job_id:
        raise AppError(404, "NOT_FOUND", "Tag not found in this job")
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    db.add(row)
    db.flush()
    return row


def delete_tag(db: Session, job_id: UUID, uid: UUID) -> None:
    editable(db, job_id)
    tag = repo.get(db, JobTag, uid, lock=True)
    if tag.job_id != job_id:
        raise AppError(404, "NOT_FOUND", "Tag not found in this job")
    if any(check(db, uid) for check in tag_reference_checks):
        raise AppError(409, "TAG_REFERENCED", "Other records reference this tag")
    tag.is_deleted = True
    db.flush()


def save_invoice(db: Session, job_id: UUID, data: s.InvoiceIn, uid: UUID | None = None) -> Invoice:
    from app.services.job_rules import writable_job
    writable_job(db,job_id,'invoice')
    row = repo.get(db, Invoice, uid, lock=True) if uid else Invoice(job_id=job_id)
    if row.job_id != job_id:
        raise AppError(404, "NOT_FOUND", "Invoice not found in this job")
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    db.add(row)
    db.flush()
    return row


def delete_invoice(db: Session, job_id: UUID, uid: UUID) -> None:
    from app.services.job_rules import writable_job
    writable_job(db,job_id,'invoice')
    row = repo.get(db, Invoice, uid, lock=True)
    if row.job_id != job_id:
        raise AppError(404, "NOT_FOUND", "Invoice not found in this job")
    row.is_deleted = True
    db.flush()


def overview(db: Session) -> s.Overview:
    counts: dict[str, int] = {
        status: count
        for status, count in db.execute(select(Job.status, func.count()).group_by(Job.status))
    }
    delayed = db.scalar(select(func.count()).select_from(Job).where(repo.delayed_clause())) or 0
    amount = db.scalar(
        select(func.coalesce(func.sum(Job.po_value), 0)).where(Job.status.in_(["active", "hold"]))
    )
    recent = db.scalars(select(Job).order_by(Job.created_at.desc()).limit(10)).all()
    today = today_india()
    this_start = month_range(today, 0)[0]
    next_start = month_range(today, 1)[0]
    next_end = month_range(today, 2)[0]
    due_this = (
        db.scalar(
            select(func.count())
            .select_from(Job)
            .where(Job.delivery_date >= this_start, Job.delivery_date < next_start)
        )
        or 0
    )
    due_next = (
        db.scalar(
            select(func.count())
            .select_from(Job)
            .where(Job.delivery_date >= next_start, Job.delivery_date < next_end)
        )
        or 0
    )
    due_later = (
        db.scalar(select(func.count()).select_from(Job).where(Job.delivery_date >= next_end)) or 0
    )
    planned = (
        db.scalar(
            select(func.count(func.distinct(ProductionPlan.job_tag_id))).where(
                ProductionPlan.planned_start_date.is_not(None),
                ProductionPlan.actual_start_date.is_(None),
            )
        )
        or 0
    )
    in_production = (
        db.scalar(
            select(func.count(func.distinct(ProductionPlan.job_tag_id))).where(
                ProductionPlan.actual_start_date.is_not(None),
                ProductionPlan.status.not_in(["completed", "cancelled"]),
            )
        )
        or 0
    )
    not_taken = max(counts.get("active", 0) - planned - in_production, 0)
    return s.Overview(
        total=sum(counts.values()),
        active=counts.get("active", 0),
        hold=counts.get("hold", 0),
        delayed=delayed,
        completed=counts.get("completed", 0),
        active_order_value=amount or Decimal(0),
        due_this_month=due_this,
        due_next_month=due_next,
        due_after_next_month=due_later,
        not_taken_up=not_taken,
        planned=planned,
        in_production=in_production,
        recent_jobs=[job_out(db, job) for job in recent],
    )
