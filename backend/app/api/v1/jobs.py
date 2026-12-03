from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends

from app.deps.auth import User
from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.models.entities import Job, JobTag
from app.repositories import admin as repo
from app.schemas import admin as s
from app.services import admin as svc
from app.utils.pagination import Params

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("", response_model=s.Page[s.JobOut], dependencies=[Depends(permit("jobs", "view"))])
def jobs(
    db: DB,
    p: Params,
    status: s.Status | None = None,
    customer_id: UUID | None = None,
    delivery_from: date | None = None,
    delivery_to: date | None = None,
    delayed: bool | None = None,
    due_this_month: bool = False,
    due_next_month: bool = False,
) -> s.Page[s.JobOut]:
    rows, total = repo.list_jobs(
        db,
        p,
        status,
        customer_id,
        delivery_from,
        delivery_to,
        delayed,
        due_this_month,
        due_next_month,
    )
    return s.Page(items=svc.jobs_out(db, rows), total=total, page=p.page, page_size=p.page_size)


@router.post(
    "", response_model=s.JobOut, status_code=201, dependencies=[Depends(permit("jobs", "create"))]
)
def create(data: s.JobCreate, db: DB) -> s.JobOut:
    return svc.job_out(db, svc.save_job(db, data))


@router.get("/{uid}", response_model=s.JobDetail, dependencies=[Depends(permit("jobs", "view"))])
def detail(uid: UUID, db: DB, user: User) -> s.JobDetail:
    return svc.job_detail(db, uid, user)


@router.put("/{uid}", response_model=s.JobOut, dependencies=[Depends(permit("jobs", "edit"))])
def update(uid: UUID, data: s.JobIn, db: DB) -> s.JobOut:
    return svc.job_out(db, svc.save_job(db, data, uid))


@router.post(
    "/{uid}/status", response_model=s.JobOut, dependencies=[Depends(permit("jobs", "edit"))]
)
def status(uid: UUID, data: s.StatusIn, db: DB, user: User) -> s.JobOut:
    return svc.job_out(db, svc.change_status(db, uid, data, user.profile.id))


@router.post(
    "/{uid}/dispatch", response_model=s.JobOut, dependencies=[Depends(permit("jobs", "edit"))]
)
def dispatch(uid: UUID, db: DB) -> s.JobOut:
    return svc.job_out(db, svc.dispatch(db, uid))


@router.get(
    "/{uid}/tags", response_model=s.Page[s.TagOut], dependencies=[Depends(permit("jobs", "view"))]
)
def tags(uid: UUID, db: DB, p: Params) -> s.Page[s.TagOut]:
    from sqlalchemy import select

    repo.get(db, Job, uid)
    stmt = select(JobTag).where(
        JobTag.job_id == uid, ~JobTag.is_deleted, JobTag.tag_number.ilike(f"%{p.q}%")
    )
    rows, total = repo.paginate(db, stmt, JobTag, p, {"tag_number", "quantity", "item_rate"})
    return s.Page(
        items=[s.TagOut.model_validate(r) for r in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


@router.post(
    "/{uid}/tags",
    response_model=s.TagOut,
    status_code=201,
    dependencies=[Depends(permit("jobs", "edit"))],
)
def add_tag(uid: UUID, data: s.TagIn, db: DB) -> JobTag:
    return svc.save_tag(db, uid, data)


@router.put(
    "/{uid}/tags/{tag_id}", response_model=s.TagOut, dependencies=[Depends(permit("jobs", "edit"))]
)
def update_tag(uid: UUID, tag_id: UUID, data: s.TagIn, db: DB) -> JobTag:
    return svc.save_tag(db, uid, data, tag_id)


@router.delete(
    "/{uid}/tags/{tag_id}",
    response_model=s.Message,
    dependencies=[Depends(permit("jobs", "delete"))],
)
def remove_tag(uid: UUID, tag_id: UUID, db: DB) -> s.Message:
    svc.delete_tag(db, uid, tag_id)
    return s.Message(message="Tag removed")
