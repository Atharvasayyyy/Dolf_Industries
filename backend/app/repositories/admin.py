from datetime import date, datetime
from typing import TypeVar
from uuid import UUID

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import AppError
from app.models.entities import (
    AuditLog,
    Customer,
    Invoice,
    Job,
    JobTag,
    Permission,
    Profile,
    Record,
    Role,
    RolePermission,
)
from app.utils.filtering import month_range, sort_parts, today_india
from app.utils.pagination import ListParams

R = TypeVar("R", bound=Record)


def get(db: Session, model: type[R], uid: UUID, *, lock: bool = False) -> R:
    stmt = select(model).where(model.id == uid)
    if lock:
        stmt = stmt.with_for_update()
    row = db.scalar(stmt)
    if row is None or getattr(row, "is_deleted", False):
        raise AppError(404, "NOT_FOUND", "Record not found")
    return row


def paginate(
    db: Session, stmt: Select[tuple[R]], model: type[R], params: ListParams, allowed: set[str]
) -> tuple[list[R], int]:
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    field, descending = sort_parts(params.sort, allowed | {"created_at", "updated_at"})
    column = getattr(model, field)
    ordered = stmt.order_by(column.desc() if descending else column.asc(), model.id)
    rows = db.scalars(
        ordered.offset((params.page - 1) * params.page_size).limit(params.page_size)
    ).all()
    return list(rows), total


def permissions(db: Session) -> list[Permission]:
    return list(db.scalars(select(Permission).order_by(Permission.module, Permission.action)))


def role_permission_ids(db: Session, uid: UUID) -> list[UUID]:
    return list(
        db.scalars(select(RolePermission.permission_id).where(RolePermission.role_id == uid))
    )


def list_roles(db: Session, p: ListParams) -> tuple[list[Role], int]:
    return paginate(db, select(Role).where(Role.name.ilike(f"%{p.q}%")), Role, p, {"name"})


def list_users(
    db: Session, p: ListParams, role_id: UUID | None, active: bool | None
) -> tuple[list[Profile], int]:
    stmt = select(Profile).where(
        or_(Profile.name.ilike(f"%{p.q}%"), Profile.email.ilike(f"%{p.q}%"))
    )
    if role_id:
        stmt = stmt.where(Profile.role_id == role_id)
    if active is not None:
        stmt = stmt.where(Profile.is_active == active)
    return paginate(db, stmt, Profile, p, {"name", "email", "is_active"})


def list_customers(db: Session, p: ListParams) -> tuple[list[Customer], int]:
    stmt = select(Customer).where(
        ~Customer.is_deleted,
        or_(
            Customer.name.ilike(f"%{p.q}%"),
            Customer.email.ilike(f"%{p.q}%"),
            Customer.phone.ilike(f"%{p.q}%"),
        ),
    )
    return paginate(db, stmt, Customer, p, {"name", "email", "phone"})


def delayed_clause() -> ColumnElement[bool]:
    return (
        (Job.delivery_date < today_india())
        & Job.status.not_in(["completed", "cancelled"])
        & Job.dispatched_at.is_(None)
    )


def list_jobs(
    db: Session,
    p: ListParams,
    status: str | None = None,
    customer_id: UUID | None = None,
    delivery_from: date | None = None,
    delivery_to: date | None = None,
    delayed: bool | None = None,
    due_this_month: bool = False,
    due_next_month: bool = False,
) -> tuple[list[Job], int]:
    tag_search = select(JobTag.job_id).where(
        ~JobTag.is_deleted, JobTag.tag_number.ilike(f"%{p.q}%")
    )
    stmt = select(Job).where(
        or_(
            Job.job_number.ilike(f"%{p.q}%"),
            Job.po_number.ilike(f"%{p.q}%"),
            Job.id.in_(tag_search),
        )
    )
    if status:
        stmt = stmt.where(Job.status == status)
    if customer_id:
        stmt = stmt.where(Job.customer_id == customer_id)
    if delivery_from:
        stmt = stmt.where(Job.delivery_date >= delivery_from)
    if delivery_to:
        stmt = stmt.where(Job.delivery_date <= delivery_to)
    if delayed is not None:
        stmt = stmt.where(delayed_clause() if delayed else ~delayed_clause())
    if due_this_month or due_next_month:
        start, end = month_range(today_india(), 1 if due_next_month else 0)
        stmt = stmt.where(Job.delivery_date >= start, Job.delivery_date < end)
    return paginate(
        db, stmt, Job, p, {"job_number", "po_number", "po_value", "delivery_date", "status"}
    )


def tags(db: Session, job_id: UUID) -> list[JobTag]:
    return list(
        db.scalars(
            select(JobTag)
            .where(JobTag.job_id == job_id, ~JobTag.is_deleted)
            .order_by(JobTag.created_at)
        )
    )


def job_invoices(db: Session, job_id: UUID) -> list[Invoice]:
    return list(
        db.scalars(
            select(Invoice)
            .where(Invoice.job_id == job_id, ~Invoice.is_deleted)
            .order_by(Invoice.invoice_date.desc())
        )
    )


def list_invoices(
    db: Session,
    p: ListParams,
    job_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> tuple[list[Invoice], int]:
    stmt = select(Invoice).where(~Invoice.is_deleted, Invoice.invoice_number.ilike(f"%{p.q}%"))
    if job_id:
        stmt = stmt.where(Invoice.job_id == job_id)
    if date_from:
        stmt = stmt.where(Invoice.invoice_date >= date_from)
    if date_to:
        stmt = stmt.where(Invoice.invoice_date <= date_to)
    return paginate(db, stmt, Invoice, p, {"invoice_number", "invoice_date", "amount"})


def list_audit(
    db: Session,
    p: ListParams,
    table: str | None = None,
    record_id: UUID | None = None,
    job_id: UUID | None = None,
    actor: UUID | None = None,
    action: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> tuple[list[AuditLog], int]:
    stmt = select(AuditLog).where(
        or_(AuditLog.table_name.ilike(f"%{p.q}%"), AuditLog.action.ilike(f"%{p.q}%"))
    )
    for value, column in [
        (table, AuditLog.table_name),
        (record_id, AuditLog.record_id),
        (job_id, AuditLog.job_id),
        (actor, AuditLog.actor_id),
        (action, AuditLog.action),
    ]:
        if value is not None:
            stmt = stmt.where(column == value)
    if date_from:
        stmt = stmt.where(AuditLog.created_at >= date_from)
    if date_to:
        stmt = stmt.where(AuditLog.created_at <= date_to)
    return paginate(db, stmt, AuditLog, p, {"table_name", "action"})
