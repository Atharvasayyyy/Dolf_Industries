"""One closed-job policy for every module's linked writes."""

from typing import Literal
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.entities import Job, JobTag
from app.repositories.admin import get

WriteScope = Literal[
    "job",
    "tag",
    "invoice",
    "production",
    "quality",
    "stock_issue",
    "stock_return",
    "receipt",
    "attachment",
    "procurement",
]
COMPLETED_BLOCKED: frozenset[WriteScope] = frozenset(
    {"job", "tag", "production", "quality", "stock_issue"}
)


def assert_job_writable(job: Job, scope: WriteScope) -> None:
    if job.status == "cancelled" or job.status == "completed" and scope in COMPLETED_BLOCKED:
        raise AppError(409, "JOB_READ_ONLY", "Reopen this job before making changes")


def writable_job(db: Session, uid: UUID, scope: WriteScope) -> Job:
    job = get(db, Job, uid, lock=True)
    assert_job_writable(job, scope)
    return job


def writable_tag(db: Session, uid: UUID, scope: WriteScope) -> JobTag:
    tag = get(db, JobTag, uid)
    writable_job(db, tag.job_id, scope)
    return tag
