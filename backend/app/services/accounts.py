"""Shared SQL filters, pagination and exact financial aggregates for Accounts/exports."""

from datetime import date
from decimal import Decimal
from typing import Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator
from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.orm import Session

from app.models.entities import Customer, Invoice, Job
from app.repositories.phase2 import page_rows
from app.schemas import phase3 as s
from app.schemas.admin import Page, Status
from app.utils.filtering import today_india
from app.utils.pagination import ListParams


class AccountFilters(BaseModel):
    q: str = Field(default="", max_length=200)
    customer_id: UUID | None = None
    client: str = ""
    status: Status | None = None
    delivery_from: date | None = None
    delivery_to: date | None = None
    invoice_from: date | None = None
    invoice_to: date | None = None
    invoiced: bool | None = None
    job_id: UUID | None = None
    scheduled: bool | None = None

    @model_validator(mode="after")
    def valid_ranges(self) -> Self:
        for start, end in [
            (self.delivery_from, self.delivery_to),
            (self.invoice_from, self.invoice_to),
        ]:
            if start and end and start > end:
                raise ValueError("Start date must be on or before end date")
        return self


def jobs_query(
    filters: AccountFilters,
) -> Select[
    tuple[
        UUID,
        str,
        UUID,
        str,
        str | None,
        Decimal,
        str | None,
        Decimal,
        int,
        Decimal,
        str,
        date | None,
    ]
]:
    totals = (
        select(
            Invoice.job_id,
            func.sum(Invoice.amount).label("billed"),
            func.count().label("invoice_count"),
        )
        .where(~Invoice.is_deleted)
        .group_by(Invoice.job_id)
        .subquery()
    )
    billed = func.coalesce(totals.c.billed, 0)
    stmt = (
        select(
            Job.id,
            Job.job_number,
            Job.customer_id,
            Customer.name.label("customer_name"),
            Job.po_number,
            Job.po_value,
            Job.payment_terms,
            billed.label("invoiced_total"),
            func.coalesce(totals.c.invoice_count, 0).label("invoice_count"),
            func.greatest(Job.po_value - billed, 0).label("balance_not_invoiced"),
            Job.status,
            Job.delivery_date,
        )
        .join(Customer, Customer.id == Job.customer_id)
        .outerjoin(totals, totals.c.job_id == Job.id)
    )
    if filters.customer_id:
        stmt = stmt.where(Job.customer_id == filters.customer_id)
    if filters.client:
        stmt = stmt.where(Customer.name == filters.client)
    if filters.status:
        stmt = stmt.where(Job.status == filters.status)
    if filters.job_id:
        stmt = stmt.where(Job.id == filters.job_id)
    if filters.scheduled is not None:
        stmt = stmt.where(
            Job.delivery_date.is_not(None) if filters.scheduled else Job.delivery_date.is_(None)
        )
    if filters.delivery_from:
        stmt = stmt.where(Job.delivery_date >= filters.delivery_from)
    if filters.delivery_to:
        stmt = stmt.where(Job.delivery_date <= filters.delivery_to)
    if filters.invoiced is not None:
        stmt = stmt.where(
            func.coalesce(totals.c.invoice_count, 0) > 0
            if filters.invoiced
            else func.coalesce(totals.c.invoice_count, 0) == 0
        )
    dated = select(Invoice.id).where(Invoice.job_id == Job.id, ~Invoice.is_deleted)
    if filters.invoice_from:
        dated = dated.where(Invoice.invoice_date >= filters.invoice_from)
    if filters.invoice_to:
        dated = dated.where(Invoice.invoice_date <= filters.invoice_to)
    if filters.invoice_from or filters.invoice_to:
        stmt = stmt.where(dated.exists())
    if filters.q:
        needle = f"%{filters.q}%"
        stmt = stmt.where(
            or_(
                Job.job_number.ilike(needle),
                Job.po_number.ilike(needle),
                Customer.name.ilike(needle),
                dated.where(
                    or_(Invoice.invoice_number.ilike(needle), Invoice.notes.ilike(needle))
                ).exists(),
            )
        )
    return stmt


def invoices_query(
    filters: AccountFilters,
) -> Select[tuple[UUID, str, date, Decimal, str | None, UUID, str, str, Status, date | None]]:
    selected = jobs_query(filters).subquery()
    stmt = (
        select(
            Invoice.id,
            Invoice.invoice_number,
            Invoice.invoice_date,
            Invoice.amount,
            Invoice.notes,
            Job.id.label("job_id"),
            Job.job_number,
            Customer.name.label("customer_name"),
            Job.status,
            Job.delivery_date,
        )
        .join(Job, Job.id == Invoice.job_id)
        .join(Customer, Customer.id == Job.customer_id)
        .where(~Invoice.is_deleted, Job.id.in_(select(selected.c.id)))
    )
    if filters.invoice_from:
        stmt = stmt.where(Invoice.invoice_date >= filters.invoice_from)
    if filters.invoice_to:
        stmt = stmt.where(Invoice.invoice_date <= filters.invoice_to)
    if filters.q:
        needle = f"%{filters.q}%"
        stmt = stmt.where(
            or_(
                Invoice.invoice_number.ilike(needle),
                Invoice.notes.ilike(needle),
                Job.job_number.ilike(needle),
                Job.po_number.ilike(needle),
                Customer.name.ilike(needle),
            )
        )
    return stmt


def jobs(db: Session, filters: AccountFilters, p: ListParams) -> Page[s.AccountJob]:
    rows, total = page_rows(
        db, jobs_query(filters).order_by(Job.delivery_date.nulls_last(), Job.job_number, Job.id), p
    )
    return Page(
        items=[s.AccountJob.model_validate(row._mapping) for row in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


def invoices(db: Session, filters: AccountFilters, p: ListParams) -> Page[s.AccountInvoice]:
    rows, total = page_rows(
        db, invoices_query(filters).order_by(Invoice.invoice_date.desc(), Invoice.id), p
    )
    return Page(
        items=[s.AccountInvoice.model_validate(row._mapping) for row in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


def summary(db: Session, filters: AccountFilters) -> s.AccountsSummary:
    rows = jobs_query(filters).subquery()
    values = db.execute(
        select(
            func.count().label("total_jobs"),
            func.coalesce(func.sum(rows.c.po_value), 0).label("total_po_value"),
            func.coalesce(func.sum(rows.c.invoiced_total), 0).label("total_invoiced"),
            func.coalesce(func.sum(rows.c.balance_not_invoiced), 0).label("total_not_invoiced"),
            func.coalesce(func.sum(rows.c.invoice_count), 0).label("invoice_count"),
            func.count().filter(rows.c.status == "active").label("active_jobs"),
            func.count().filter(rows.c.status == "completed").label("completed_jobs"),
            func.min(
                case(
                    (
                        (rows.c.delivery_date >= today_india())
                        & rows.c.status.not_in(["completed", "cancelled"]),
                        rows.c.delivery_date,
                    )
                )
            ).label("next_delivery"),
        )
    ).one()
    selected = invoices_query(filters).subquery()
    invoice_values = db.execute(
        select(
            func.count().label("matching_invoice_count"),
            func.coalesce(func.sum(selected.c.amount), 0).label("matching_invoice_value"),
        )
    ).one()
    return s.AccountsSummary(**values._mapping, **invoice_values._mapping)
