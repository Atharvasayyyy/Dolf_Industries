"""A single filtered snapshot for management. No queries inside job loops."""

from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Literal, Self
from uuid import UUID
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.entities import Customer, Invoice, Job, JobTag
from app.models.phase2 import (
    Material,
    ProductionPlan,
    ProductionStageTemplate,
    ProductionTagStage,
    StockTransaction,
)
from app.schemas import phase3 as s
from app.utils.filtering import month_range, today_india

INDIA = ZoneInfo("Asia/Kolkata")


class DashboardFilters(BaseModel):
    q: str = Field(default="", max_length=200)
    customer_id: UUID | None = None
    status: Literal["active", "hold", "completed", "cancelled"] | None = None
    department: Literal["production", "por", "site"] | None = None
    date_from: date | None = None
    date_to: date | None = None

    @model_validator(mode="after")
    def valid_range(self) -> Self:
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("Delivery date from must be on or before date to")
        return self


def section(rows: list[s.DashboardJob]) -> s.ManagementSection:
    return s.ManagementSection(
        count=len(rows), value=sum((x.po_value for x in rows), Decimal(0)), jobs=rows
    )


def management_snapshot(
    db: Session, filters: DashboardFilters | None = None, job_ids: list[UUID] | None = None
) -> s.ManagementDashboard:
    filters = filters or DashboardFilters()
    today = today_india()
    first, next_month = month_range(today)
    _, after_next = month_range(today, 1)
    previous, _ = month_range(today, -1)
    invoices = (
        select(
            Invoice.job_id, func.sum(Invoice.amount).label("amount"), func.count().label("count")
        )
        .where(~Invoice.is_deleted)
        .group_by(Invoice.job_id)
        .subquery()
    )
    stmt = (
        select(
            Job,
            Customer,
            func.coalesce(invoices.c.amount, 0),
            func.coalesce(invoices.c.count, 0),
            Job.completed_at,
        )
        .join(Customer, Customer.id == Job.customer_id)
        .outerjoin(invoices, invoices.c.job_id == Job.id)
    )
    if job_ids is not None:
        stmt = stmt.where(Job.id.in_(job_ids))
    if filters.q:
        stmt = stmt.where(Job.job_number.ilike(f"%{filters.q.strip()}%"))
    if filters.customer_id:
        stmt = stmt.where(Job.customer_id == filters.customer_id)
    if filters.status:
        stmt = stmt.where(Job.status == filters.status)
    if filters.date_from:
        stmt = stmt.where(Job.delivery_date >= filters.date_from)
    if filters.date_to:
        stmt = stmt.where(Job.delivery_date <= filters.date_to)
    if filters.department:
        stmt = stmt.where(
            select(StockTransaction.id)
            .where(
                StockTransaction.job_id == Job.id,
                StockTransaction.txn_type == "outward",
                StockTransaction.issue_department == filters.department,
            )
            .exists()
        )
    records = list(db.execute(stmt.order_by(Job.job_number, Job.id)))
    # Use the filtered SELECT as a subquery instead of binding thousands of IDs.
    selected = stmt.with_only_columns(Job.id).order_by(None).subquery()
    selected_ids = select(selected.c.id)
    plans: dict[UUID, list[ProductionPlan | None]] = defaultdict(list)
    for job_id, tag_id, plan in db.execute(
        select(JobTag.job_id, JobTag.id, ProductionPlan)
        .outerjoin(ProductionPlan, ProductionPlan.job_tag_id == JobTag.id)
        .where(~JobTag.is_deleted, JobTag.job_id.in_(selected_ids))
    ):
        plans[job_id].append(plan)
    stages: dict[UUID, list[tuple[ProductionTagStage, str]]] = defaultdict(list)
    for job_id, stage, name in db.execute(
        select(JobTag.job_id, ProductionTagStage, ProductionStageTemplate.name)
        .join(ProductionTagStage, ProductionTagStage.job_tag_id == JobTag.id)
        .join(
            ProductionStageTemplate,
            ProductionStageTemplate.id == ProductionTagStage.stage_template_id,
        )
        .where(~JobTag.is_deleted, JobTag.job_id.in_(selected_ids))
        .order_by(ProductionStageTemplate.sequence, ProductionStageTemplate.name)
    ):
        stages[job_id].append((stage, name))
    consumed: dict[UUID, list[s.MaterialConsumption]] = defaultdict(list)
    stock = (
        select(
            StockTransaction.job_id, Material.unit_of_measure, func.sum(StockTransaction.issued_qty)
        )
        .join(Material, Material.id == StockTransaction.material_id)
        .where(StockTransaction.txn_type == "outward", StockTransaction.job_id.in_(selected_ids))
    )
    if filters.department:
        stock = stock.where(StockTransaction.issue_department == filters.department)
    for job_id, unit, quantity in db.execute(
        stock.group_by(StockTransaction.job_id, Material.unit_of_measure).order_by(
            Material.unit_of_measure
        )
    ):
        consumed[job_id].append(s.MaterialConsumption(unit=unit, quantity=quantity))
    clients: list[s.ClientChoice] = [
        {"id": str(uid), "name": name}
        for uid, name in db.execute(
            select(Customer.id, Customer.name)
            .where(select(Job.id).where(Job.customer_id == Customer.id).exists())
            .order_by(Customer.name, Customer.id)
        )
    ]
    rows: list[s.DashboardJob] = []
    for job, customer, billed, invoice_count, completed_at in records:
        job_plans = plans[job.id]
        statuses = [p.status if p else "not_taken_up" for p in job_plans]
        state = (
            "in_production"
            if "in_production" in statuses
            else "planned"
            if "planned" in statuses
            else "completed"
            if statuses and all(x == "completed" for x in statuses)
            else "not_taken_up"
        )
        job_stages = stages[job.id]
        starts = [p.actual_start_date for p in job_plans if p and p.actual_start_date]
        done = sum(stage.status == "done" for stage, _ in job_stages)
        rows.append(
            s.DashboardJob(
                id=job.id,
                job_number=job.job_number,
                customer_id=customer.id,
                customer_name=customer.name,
                po_number=job.po_number,
                po_value=job.po_value,
                payment_terms=job.payment_terms,
                invoiced_total=billed,
                invoice_count=invoice_count,
                balance_not_invoiced=max(job.po_value - billed, Decimal(0)),
                status=job.status,
                delivery_date=job.delivery_date,
                updated_at=job.updated_at,
                dispatched_at=job.dispatched_at,
                completed_at=completed_at if job.status == "completed" else None,
                production_state=state,
                current_stages=list(
                    dict.fromkeys(
                        name for stage, name in job_stages if stage.status == "in_progress"
                    )
                ),
                material_consumption=consumed[job.id],
                days_since_started=max(0, (today - min(starts)).days) if starts else None,
                stages_done=done,
                stages_total=len(job_stages),
                progress_percent=round(done * 100 / len(job_stages)) if job_stages else 0,
                production_blockers=[
                    label for label, field in (
                        ("Drawings pending", "drawing_available"),
                        ("Materials pending", "all_materials_available"),
                    )
                    if any(p and p.status != "completed" and not getattr(p, field) for p in job_plans)
                ],
            )
        )
    pending = [
        row
        for row in rows
        if row.status not in ("completed", "cancelled") and row.dispatched_at is None
    ]

    # The delivery buckets partition pending orders, including overdue and undated jobs.
    def due(start: date, end: date) -> list[s.DashboardJob]:
        return [row for row in pending if row.delivery_date and start <= row.delivery_date < end]

    production_rows = {
        state: [row for row in pending if row.production_state == state]
        for state in ("not_taken_up", "planned", "in_production", "completed")
    }
    monthly: list[s.MonthBucket] = []
    for offset in range(12):
        start, end = month_range(today, offset)
        group = due(start, end)
        monthly.append(
            {"month": start.strftime("%Y-%m"), "count": len(group), "value": section(group).value}
        )
    completed = [row for row in rows if row.status == "completed"]

    def local_date(value: datetime) -> date:
        return value.astimezone(INDIA).date()

    last_dispatched = [
        row
        for row in completed
        if row.completed_at
        and row.dispatched_at
        and previous <= local_date(row.completed_at) < first
        and previous <= local_date(row.dispatched_at) < first
    ]
    this_completed = [
        row
        for row in completed
        if row.completed_at and first <= local_date(row.completed_at) <= today
    ]
    return s.ManagementDashboard(
        total_orders=len(rows),
        total_po_value=section(rows).value,
        completed=len(completed),
        cancelled=sum(row.status == "cancelled" for row in rows),
        active=sum(row.status == "active" for row in rows),
        hold=sum(row.status == "hold" for row in rows),
        delayed=sum(row.delivery_date is not None and row.delivery_date < today for row in pending),
        delayed_jobs=section(
            sorted(
                [row for row in pending if row.delivery_date and row.delivery_date < today],
                key=lambda row: (row.delivery_date, row.job_number, str(row.id)),
            )
        ),
        orders_on_hand=section(pending),
        due_this_month=section(due(first, next_month)),
        due_next_month=section(due(next_month, after_next)),
        due_after_next_month=section(
            [row for row in pending if row.delivery_date and row.delivery_date >= after_next]
        ),
        overdue=section(
            [row for row in pending if row.delivery_date and row.delivery_date < first]
        ),
        unscheduled=section([row for row in pending if row.delivery_date is None]),
        not_taken_up=section(production_rows["not_taken_up"]),
        planned=section(production_rows["planned"]),
        in_production=section(production_rows["in_production"]),
        production_finished=section(production_rows["completed"]),
        completed_last_month_dispatched=section(last_dispatched),
        completed_this_month=section(this_completed),
        completion_date_unknown=sum(row.completed_at is None for row in completed),
        all_jobs=rows,
        recent_jobs=sorted(rows, key=lambda row: (row.updated_at, str(row.id)), reverse=True)[:10],
        status_distribution=[
            {
                "status": status,
                "count": len([row for row in rows if row.status == status]),
                "value": section([row for row in rows if row.status == status]).value,
            }
            for status in ("active", "hold", "completed", "cancelled")
        ],
        due_by_month=monthly,
        order_value_by_due_month=monthly,
        production_status=[
            {"status": state, "count": len(group), "value": section(group).value}
            for state, group in production_rows.items()
        ],
        clients=clients,
        departments=["production", "por", "site"],
        as_of=today,
        generated_at=datetime.now(timezone.utc),
    )
