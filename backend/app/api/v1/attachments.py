from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from starlette.concurrency import run_in_threadpool

from app.core.errors import AppError
from app.deps.auth import User
from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.schemas import attachments as s
from app.services import attachments as svc

router = APIRouter(prefix="/attachments", tags=["attachments"])


@router.post(
    "/request",
    response_model=s.UploadTicket,
    dependencies=[Depends(permit("attachments", "create"))],
)
def request_upload(data: s.AttachmentRequest, db: DB, user: User, response: Response) -> s.UploadTicket:
    response.headers["Cache-Control"] = "no-store"
    return svc.request_upload(db, user, data)


@router.get("/contexts", dependencies=[Depends(permit("attachments", "view"))])
def contexts(job_id: UUID, db: DB, user: User) -> list[dict[str, Any]]:
    return svc.contexts(db, user, job_id)


@router.get(
    "", response_model=list[s.AttachmentOut], dependencies=[Depends(permit("attachments", "view"))]
)
def attachments(
    entity_type: s.EntityType, entity_id: UUID, db: DB, user: User, include_archived: bool = False
) -> list[s.AttachmentOut]:
    return svc.list_attachments(db, user, entity_type, entity_id, include_archived)


@router.put(
    "/{uid}/content",
    response_model=s.AttachmentOut,
    dependencies=[Depends(permit("attachments", "create"))],
)
async def upload_content(uid: UUID, request: Request, db: DB, user: User) -> s.AttachmentOut:
    row, _ = svc.get_attachment(db, user, uid, "create")
    if row.uploaded_by != user.profile.id:
        raise AppError(403, "FORBIDDEN", "Only the uploader may complete this upload")
    length = request.headers.get("content-length")
    if length and (not length.isdecimal() or int(length) > svc.MAX_SIZE):
        raise AppError(413, "FILE_TOO_LARGE", "Files must be 20 MB or smaller")
    content = bytearray()
    async for chunk in request.stream():
        content.extend(chunk)
        if len(content) > min(svc.MAX_SIZE, row.size_bytes):
            raise AppError(413, "FILE_TOO_LARGE", "Upload exceeds the declared file size")
    return await run_in_threadpool(
        svc.store_content, db, user, uid, bytes(content), request.headers.get("content-type", "")
    )


@router.get(
    "/{uid}/download",
    response_model=s.SignedDownload,
    dependencies=[Depends(permit("attachments", "view"))],
)
def download(uid: UUID, db: DB, user: User, response: Response, preview: bool = False) -> s.SignedDownload:
    response.headers["Cache-Control"] = "no-store"
    return svc.download(db, user, uid, preview)


@router.get(
    "/{uid}", response_model=s.AttachmentOut, dependencies=[Depends(permit("attachments", "view"))]
)
def details(uid: UUID, db: DB, user: User) -> s.AttachmentOut:
    row, _ = svc.get_attachment(db, user, uid)
    if row.upload_status != "ready":
        raise AppError(404, "NOT_FOUND", "Document is not available")
    if row.archived_at:
        svc.permission(user, "attachments", "delete")
    return svc.metadata(db, row)


@router.delete(
    "/{uid}",
    response_model=s.AttachmentOut,
    dependencies=[Depends(permit("attachments", "delete"))],
)
def archive(uid: UUID, data: s.ArchiveReason, db: DB, user: User) -> s.AttachmentOut:
    return svc.archive(db, user, uid, data.reason)


@router.post(
    "/{uid}/restore",
    response_model=s.AttachmentOut,
    dependencies=[Depends(permit("attachments", "delete"))],
)
def restore(uid: UUID, data: s.ArchiveReason, db: DB, user: User) -> s.AttachmentOut:
    return svc.archive(db, user, uid, data.reason, restore=True)
