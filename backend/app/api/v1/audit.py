from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends

from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.models.entities import Job
from app.repositories import admin as repo
from app.schemas import admin as s
from app.utils.pagination import Params

router = APIRouter(tags=["audit"])


@router.get(
    "/audit-logs",
    response_model=s.Page[s.AuditOut],
    dependencies=[Depends(permit("audit", "view"))],
)
def logs(
    db: DB,
    p: Params,
    table: str | None = None,
    record_id: UUID | None = None,
    job_id: UUID | None = None,
    actor: UUID | None = None,
    action: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> s.Page[s.AuditOut]:
    rows, total = repo.list_audit(
        db, p, table, record_id, job_id, actor, action, date_from, date_to
    )
    return s.Page(
        items=[s.AuditOut.model_validate(r) for r in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


@router.get(
    "/jobs/{uid}/history",
    response_model=s.Page[s.AuditOut],
    dependencies=[Depends(permit("jobs", "view")), Depends(permit("audit", "view"))],
)
def history(uid: UUID, db: DB, p: Params) -> s.Page[s.AuditOut]:
    repo.get(db, Job, uid)
    return logs(db, p, job_id=uid)
