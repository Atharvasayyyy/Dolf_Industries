from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from starlette.responses import JSONResponse, StreamingResponse

from app.deps.auth import User
from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.schemas import phase3 as s
from app.schemas.admin import Page
from app.schemas.stock_filters import StockFilters
from app.services import accounts
from app.services import phase3 as svc
from app.services.accounts import AccountFilters
from app.services.admin import audit
from app.services.export_files import ExportFormat, export_file
from app.services.management import DashboardFilters
from app.services.payload_access import forbidden_fields, readable_payload, readable_record
from app.utils.pagination import Params

router = APIRouter(tags=["phase3"])


@router.get(
    "/accounts/clients",
    response_model=Page[s.AccountClient],
    dependencies=[Depends(permit("accounts", "view"))],
)
def account_clients(db: DB, p: Params) -> Page[s.AccountClient]:
    from sqlalchemy import select

    from app.models.entities import Customer, Job
    from app.repositories.admin import paginate

    rows, total = paginate(
        db,
        select(Customer).where(
            ~Customer.is_deleted,
            Customer.name.ilike(f"%{p.q}%"),
            select(Job.id).where(Job.customer_id == Customer.id).exists(),
        ),
        Customer,
        p,
        {"name"},
    )
    return Page(
        items=[s.AccountClient.model_validate(row) for row in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


@router.get(
    "/accounts/jobs",
    response_model=Page[s.AccountJob],
    dependencies=[Depends(permit("accounts", "view"))],
)
def accounts_jobs(
    db: DB, p: Params, filters: Annotated[AccountFilters, Query()]
) -> Page[s.AccountJob]:
    return accounts.jobs(db, filters, p)


@router.get(
    "/accounts/invoices",
    response_model=Page[s.AccountInvoice],
    dependencies=[Depends(permit("accounts", "view"))],
)
def accounts_invoices(
    db: DB, p: Params, filters: Annotated[AccountFilters, Query()]
) -> Page[s.AccountInvoice]:
    return accounts.invoices(db, filters, p)


@router.get(
    "/accounts/summary",
    response_model=s.AccountsSummary,
    dependencies=[Depends(permit("accounts", "view"))],
)
def accounts_summary(db: DB, filters: Annotated[AccountFilters, Query()]) -> s.AccountsSummary:
    return accounts.summary(db, filters)


@router.get(
    "/dashboards/management",
    response_model=s.ManagementDashboard,
    dependencies=[Depends(permit("dashboard", "view"))],
)
def management(db: DB, user: User, filters: Annotated[DashboardFilters, Query()]) -> JSONResponse:
    return JSONResponse(readable_payload(svc.management(db, filters), user))


@router.get(
    "/dashboards/production",
    response_model=s.ProductionDashboard,
    dependencies=[Depends(permit("dashboard", "view"))],
)
def production(db: DB, user: User, filters: Annotated[DashboardFilters, Query()]) -> JSONResponse:
    return JSONResponse(readable_payload(svc.production(db, filters), user))


@router.get(
    "/notifications",
    response_model=Page[s.Notification],
    dependencies=[Depends(permit("dashboard", "view"))],
)
def notifications(db: DB, user: User, p: Params, kind: str | None = None) -> Page[s.Notification]:
    rows = [
        item
        for item in svc.notifications(db)
        if (item.kind == "stock" and "stores.view" in user.permissions)
        or (item.kind != "stock" and "jobs.view" in user.permissions)
    ]
    summary: dict[str, int | str] = {
        "all": len(rows),
        "delayed": sum(item.kind == "delayed" for item in rows),
        "due": sum(item.kind == "due" for item in rows),
    }
    rows = [
        item
        for item in rows
        if (not kind or item.kind == kind)
        and p.q.lower()
        in f"{item.job_number or ''} {item.customer_name or ''} {item.title} {item.message}".lower()
    ]
    return Page(
        items=rows[(p.page - 1) * p.page_size : p.page * p.page_size],
        total=len(rows),
        page=p.page,
        page_size=p.page_size,
        summary=summary,
    )


@router.get(
    "/search", response_model=Page[s.JobSearchHit], dependencies=[Depends(permit("jobs", "view"))]
)
def search(db: DB, p: Params) -> Page[s.JobSearchHit]:
    from sqlalchemy import or_, select

    from app.models.entities import Job, JobTag
    from app.repositories.admin import paginate
    from app.services.admin import jobs_out

    needle = f"%{p.q}%"
    stmt = select(Job).where(
        or_(
            Job.job_number.ilike(needle),
            Job.po_number.ilike(needle),
            select(JobTag.id)
            .where(JobTag.job_id == Job.id, ~JobTag.is_deleted, JobTag.tag_number.ilike(needle))
            .exists(),
        )
    )
    rows, total = paginate(db, stmt, Job, p, {"job_number"})
    return Page(
        items=[
            s.JobSearchHit(
                id=row.id,
                job_number=row.job_number,
                po_number=row.po_number,
                customer_name=row.customer_name,
            )
            for row in jobs_out(db, rows)
        ],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


@router.get("/exports/jobs", dependencies=[Depends(permit("jobs", "export"))])
def export_jobs(
    db: DB, user: User, fmt: ExportFormat = "csv", q: str = Query("", max_length=200)
) -> StreamingResponse:
    rows = [readable_record(row, user) for row in svc.account_jobs(db, q)]
    audit(
        db,
        "jobs",
        user.profile.id,
        "EXPORT",
        user.profile.id,
        after={"filters": q, "rows": len(rows)},
    )
    return export_file(
        rows,
        fmt,
        "jobs",
        [key for key in s.AccountJob.model_fields if key not in forbidden_fields(user)],
    )


@router.get("/exports/accounts", dependencies=[Depends(permit("accounts", "export"))])
def export_accounts(
    db: DB,
    user: User,
    filters: Annotated[AccountFilters, Query()],
    fmt: ExportFormat = "csv",
    report: Literal["jobs", "invoices"] = "jobs",
) -> StreamingResponse:
    model = s.AccountInvoice if report == "invoices" else s.AccountJob
    query = (
        accounts.invoices_query(filters) if report == "invoices" else accounts.jobs_query(filters)
    )
    rows = [model.model_validate(row._mapping).model_dump(mode="json") for row in db.execute(query)]
    audit(
        db,
        "jobs",
        user.profile.id,
        "ACCOUNTS_EXPORT",
        user.profile.id,
        after={
            "filters": filters.model_dump(mode="json", exclude_defaults=True, exclude_none=True),
            "report": report,
            "rows": len(rows),
        },
    )
    return export_file(rows, fmt, "accounts", list(model.model_fields))


@router.get("/exports/invoices", dependencies=[Depends(permit("invoices", "export"))])
def export_invoices(
    db: DB, user: User, fmt: ExportFormat = "csv", q: str = Query("", max_length=200)
) -> StreamingResponse:
    rows = [x.model_dump(mode="json") for x in svc.account_invoices(db, q)]
    audit(
        db,
        "invoices",
        user.profile.id,
        "EXPORT",
        user.profile.id,
        after={"filters": q, "rows": len(rows)},
    )
    return export_file(rows, fmt, "invoices", list(s.AccountInvoice.model_fields))


@router.get("/exports/stock-transactions", dependencies=[Depends(permit("stores", "export"))])
def export_stock(
    db: DB, user: User, filters: Annotated[StockFilters, Query()], fmt: ExportFormat = "csv"
) -> StreamingResponse:
    from app.models.entities import Job
    from app.models.phase2 import Material, StockTransaction

    columns = [
        "id",
        "txn_type",
        "material_id",
        "material_name",
        "unit_of_measure",
        "job_id",
        "job_number",
        "txn_date",
        "received_qty",
        "accepted_qty",
        "rejected_qty",
        "issued_qty",
        "adjustment_qty",
        "issue_department",
        "grn_number",
        "reason",
    ]
    rows = []
    from app.services.lists import transactions_query

    query = (
        transactions_query(**filters.model_dump())
        .with_only_columns(StockTransaction, Material, Job)
        .order_by(StockTransaction.txn_date.desc(), StockTransaction.id)
    )
    for txn, material, job in db.execute(query):
        row = {
            key: (str(getattr(txn, key)) if getattr(txn, key) is not None else "")
            for key in columns
            if hasattr(txn, key)
        }
        row.update(
            material_name=material.name,
            unit_of_measure=material.unit_of_measure,
            job_number=job.job_number if job else "",
        )
        rows.append(row)
    audit(
        db,
        "stock_transactions",
        user.profile.id,
        "EXPORT",
        user.profile.id,
        after={
            "rows": len(rows),
            "filters": filters.model_dump(mode="json", exclude_none=True, exclude_defaults=True),
        },
    )
    return export_file(rows, fmt, "stock-transactions", columns)
