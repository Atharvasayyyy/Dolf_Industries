from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends

from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.models.entities import Invoice, Job
from app.repositories import admin as repo
from app.schemas import admin as s
from app.services import admin as svc
from app.utils.pagination import Params

router = APIRouter(tags=["invoices"])


@router.get(
    "/invoices",
    response_model=s.Page[s.InvoiceOut],
    dependencies=[Depends(permit("invoices", "view"))],
)
def invoices(
    db: DB,
    p: Params,
    job_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> s.Page[s.InvoiceOut]:
    rows, total = repo.list_invoices(db, p, job_id, date_from, date_to)
    return s.Page(
        items=[s.InvoiceOut.model_validate(r) for r in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


@router.get(
    "/jobs/{job_id}/invoices",
    response_model=s.Page[s.InvoiceOut],
    dependencies=[Depends(permit("invoices", "view"))],
)
def scoped_invoices(
    job_id: UUID, db: DB, p: Params, date_from: date | None = None, date_to: date | None = None
) -> s.Page[s.InvoiceOut]:
    repo.get(db, Job, job_id)
    return invoices(db, p, job_id, date_from, date_to)


@router.get(
    "/jobs/{job_id}/invoices/{uid}",
    response_model=s.InvoiceOut,
    dependencies=[Depends(permit("invoices", "view"))],
)
def detail(job_id: UUID, uid: UUID, db: DB) -> Invoice:
    from app.core.errors import AppError

    row = repo.get(db, Invoice, uid)
    if row.job_id != job_id:
        raise AppError(404, "NOT_FOUND", "Invoice not found in this job")
    return row


@router.post(
    "/jobs/{job_id}/invoices",
    response_model=s.InvoiceOut,
    status_code=201,
    dependencies=[Depends(permit("invoices", "create"))],
)
def create(job_id: UUID, data: s.InvoiceIn, db: DB) -> Invoice:
    return svc.save_invoice(db, job_id, data)


@router.put(
    "/jobs/{job_id}/invoices/{uid}",
    response_model=s.InvoiceOut,
    dependencies=[Depends(permit("invoices", "edit"))],
)
def update(job_id: UUID, uid: UUID, data: s.InvoiceIn, db: DB) -> Invoice:
    return svc.save_invoice(db, job_id, data, uid)


@router.delete(
    "/jobs/{job_id}/invoices/{uid}",
    response_model=s.Message,
    dependencies=[Depends(permit("invoices", "delete"))],
)
def remove(job_id: UUID, uid: UUID, db: DB) -> s.Message:
    svc.delete_invoice(db, job_id, uid)
    return s.Message(message="Invoice removed")
