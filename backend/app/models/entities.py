from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from pydantic import JsonValue
from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Record(Base):
    __abstract__ = True
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Permission(Record):
    __tablename__ = "permissions"
    module: Mapped[str] = mapped_column(Text)
    action: Mapped[str] = mapped_column(Text)


class Role(Record):
    __tablename__ = "roles"
    name: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)


class RolePermission(Record):
    __tablename__ = "role_permissions"
    id: Mapped[UUID] = mapped_column(default=uuid4, unique=True, primary_key=False)
    role_id: Mapped[UUID] = mapped_column(ForeignKey("roles.id"), primary_key=True)
    permission_id: Mapped[UUID] = mapped_column(ForeignKey("permissions.id"), primary_key=True)


class Profile(Record):
    __tablename__ = "profiles"
    name: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text)
    role_id: Mapped[UUID] = mapped_column(ForeignKey("roles.id"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Customer(Record):
    __tablename__ = "customers"
    name: Mapped[str] = mapped_column(Text)
    address: Mapped[str | None] = mapped_column(Text)
    contact_person: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)
    email: Mapped[str | None] = mapped_column(Text)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class Job(Record):
    __tablename__ = "jobs"
    job_number: Mapped[str] = mapped_column(Text)
    customer_id: Mapped[UUID] = mapped_column(ForeignKey("customers.id"))
    po_number: Mapped[str | None] = mapped_column(Text)
    po_date: Mapped[date | None]
    po_value: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal(0))
    delivery_date: Mapped[date | None]
    delivery_terms: Mapped[str | None] = mapped_column(Text)
    payment_terms: Mapped[str | None] = mapped_column(Text)
    insurance_scope: Mapped[str | None] = mapped_column(Text)
    penalty_clause: Mapped[str | None] = mapped_column(Text)
    ld: Mapped[str | None] = mapped_column(Text)
    ld_terms: Mapped[str | None] = mapped_column(Text)
    status: Mapped[Literal["active", "hold", "completed", "cancelled"]] = mapped_column(
        Text, default="active"
    )
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)


class JobTag(Record):
    __tablename__ = "job_tags"
    job_id: Mapped[UUID] = mapped_column(ForeignKey("jobs.id"))
    tag_number: Mapped[str] = mapped_column(Text)
    item_description: Mapped[str | None] = mapped_column(Text)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    item_rate: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class Invoice(Record):
    __tablename__ = "invoices"
    job_id: Mapped[UUID] = mapped_column(ForeignKey("jobs.id"))
    invoice_number: Mapped[str] = mapped_column(Text)
    invoice_date: Mapped[date]
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    notes: Mapped[str | None] = mapped_column(Text)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class AuditLog(Record):
    __tablename__ = "audit_logs"
    table_name: Mapped[str] = mapped_column(Text)
    record_id: Mapped[UUID]
    job_id: Mapped[UUID | None]
    actor_id: Mapped[UUID | None]
    action: Mapped[str] = mapped_column(Text)
    before_data: Mapped[dict[str, JsonValue] | None] = mapped_column(JSONB)
    after_data: Mapped[dict[str, JsonValue] | None] = mapped_column(JSONB)
