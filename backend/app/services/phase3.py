from datetime import date
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Customer, Invoice, Job
from app.repositories.stock import balances_query
from app.schemas import phase3 as s
from app.schemas.admin import Status
from app.services import accounts
from app.services.accounts import AccountFilters
from app.services.admin import is_delayed
from app.services.management import DashboardFilters
from app.utils.filtering import today_india


def account_jobs(
    db: Session,
    q: str = "",
    customer_id: UUID | None = None,
    status: Status | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[s.AccountJob]:
    filters = AccountFilters(
        q=q, customer_id=customer_id, status=status, delivery_from=date_from, delivery_to=date_to
    )
    query = accounts.jobs_query(filters).order_by(
        Job.delivery_date.nulls_last(), Job.job_number, Job.id
    )
    return [s.AccountJob.model_validate(row._mapping) for row in db.execute(query)]


def account_invoices(
    db: Session,
    q: str = "",
    customer_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[s.AccountInvoice]:
    filters = AccountFilters(
        q=q, customer_id=customer_id, invoice_from=date_from, invoice_to=date_to
    )
    query = accounts.invoices_query(filters).order_by(Invoice.invoice_date.desc(), Invoice.id)
    return [s.AccountInvoice.model_validate(row._mapping) for row in db.execute(query)]


def management(db: Session, filters: DashboardFilters | None = None) -> s.ManagementDashboard:
    from app.services.management import management_snapshot

    return management_snapshot(db, filters)


def production(db: Session, filters: DashboardFilters | None = None) -> s.ProductionDashboard:
    snapshot = management(db, filters)
    progress: list[s.ProductionProgress] = [
        {
            "job_id": row.id,
            "job_number": row.job_number,
            "current_stage": ", ".join(row.current_stages) or None,
            "material_consumed": row.material_consumption[0].quantity
            if len(row.material_consumption) == 1
            else None,
            "material_consumption": [
                {"unit": item.unit, "quantity": item.quantity} for item in row.material_consumption
            ],
            "days_since_started": row.days_since_started,
            "progress_percent": row.progress_percent,
        }
        for row in snapshot.in_production.jobs
    ]
    return s.ProductionDashboard(
        not_taken_up=snapshot.not_taken_up.jobs,
        in_progress=progress,
        completed=[row for row in snapshot.all_jobs if row.status == "completed"],
        last_month_completed_dispatched=snapshot.completed_last_month_dispatched.jobs,
        this_month_completed=snapshot.completed_this_month.jobs,
        stage_distribution=[
            {
                "stage": name,
                "count": sum(name in row.current_stages for row in snapshot.in_production.jobs),
            }
            for name in sorted(
                {name for row in snapshot.in_production.jobs for name in row.current_stages}
            )
        ],
    )


def notifications(db: Session) -> list[s.Notification]:
    today = today_india()
    items = []
    for job, customer in db.execute(
        select(Job, Customer)
        .join(Customer, Customer.id == Job.customer_id)
        .where(Job.status.not_in(["completed", "cancelled"]))
    ):
        common = {
            "job_number": job.job_number,
            "customer_name": customer.name,
            "delivery_date": job.delivery_date,
        }
        if is_delayed(job):
            items.append(
                s.Notification(
                    id=str(job.id) + "-delay",
                    kind="delayed",
                    title="Delayed job",
                    message=f"{job.job_number} is delayed",
                    href=f"/jobs/{job.id}",
                    created_at=job.updated_at,
                    **common,
                )
            )
        if (
            job.dispatched_at is None
            and job.delivery_date
            and 0 <= (job.delivery_date - today).days <= 7
        ):
            items.append(
                s.Notification(
                    id=str(job.id) + "-due",
                    kind="due",
                    title="Job due soon",
                    message=f"{job.job_number} is due within 7 days",
                    href=f"/jobs/{job.id}",
                    created_at=job.updated_at,
                    **common,
                )
            )
    for material_id, balance, last_movement in db.execute(balances_query()):
        if balance <= 0:
            items.append(
                s.Notification(
                    id=str(material_id) + "-stock",
                    kind="stock",
                    title="Stock depleted",
                    message="A material has reached zero stock",
                    href="/stores",
                    created_at=last_movement,
                )
            )
    return sorted(
        items,
        key=lambda item: (
            {"delayed": 0, "due": 1}.get(item.kind, 2),
            item.delivery_date or date.max,
            item.job_number or "",
            item.id,
        ),
    )
