"""Private attachment lifecycle and record-level authorization."""

import hashlib
import io
from datetime import datetime, timezone
from pathlib import PurePath
from typing import Iterable, cast
from uuid import UUID, uuid4
from zipfile import BadZipFile, ZipFile

from sqlalchemy import Row, select
from sqlalchemy.orm import Session
from storage3._sync.file_api import SyncBucketProxy

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import auth_admin
from app.deps.auth import Principal
from app.models.entities import Invoice, Job, JobTag, Profile
from app.models.phase2 import Attachment, PurchaseOrder, QualityInspection, StockTransaction
from app.schemas import attachments as s
from app.schemas.admin import Page
from app.services.admin import audit, register_tag_reference_check
from app.utils.pagination import ListParams

MAX_SIZE = 20971520
TYPES = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
RECORDS: dict[
    str,
    tuple[type[Job | JobTag | Invoice | PurchaseOrder | StockTransaction | QualityInspection], str],
] = {
    "jobs": (Job, "jobs"),
    "job_tags": (JobTag, "jobs"),
    "invoices": (Invoice, "invoices"),
    "purchase_orders": (PurchaseOrder, "procurement"),
    "stock_transactions": (StockTransaction, "stores"),
    "quality_inspections": (QualityInspection, "quality"),
}


def permission(user: Principal, module: str, action: str = "view") -> None:
    if f"{module}.{action}" not in user.permissions:
        raise AppError(403, "FORBIDDEN", f"Permission required: {module}.{action}")


def record_access(
    db: Session, user: Principal, entity_type: str, entity_id: UUID
) -> tuple[UUID | None, str]:
    if entity_type not in RECORDS:
        raise AppError(422, "INVALID_RECORD_TYPE", "Unsupported attachment record type")
    model, module = RECORDS[entity_type]
    permission(user, module)
    record = cast(
        Job | JobTag | Invoice | PurchaseOrder | StockTransaction | QualityInspection | None,
        db.get(model, entity_id),
    )
    if record is None or getattr(record, "is_deleted", False):
        raise AppError(404, "NOT_FOUND", "Linked record not found")
    job_id: UUID | None
    if isinstance(record, Job):
        job_id = record.id
    elif isinstance(record, QualityInspection):
        tag = db.get(JobTag, record.job_tag_id)
        if tag is None or tag.is_deleted:
            raise AppError(404, "NOT_FOUND", "Linked tag not found")
        job_id = tag.job_id
    else:
        job_id = record.job_id
    if job_id:
        permission(user, "jobs")
        if db.get(Job, job_id) is None:
            raise AppError(404, "NOT_FOUND", "Linked job not found")
    return job_id, module


def private_bucket() -> SyncBucketProxy:
    try:
        storage = auth_admin().storage
        bucket = storage.get_bucket(settings.storage_bucket)
        if bucket.public:
            raise AppError(503, "STORAGE_NOT_PRIVATE", "Document storage must be private")
        return storage.from_(settings.storage_bucket)
    except AppError:
        raise
    except Exception:
        raise AppError(
            503, "STORAGE_UNAVAILABLE", "Private document storage is unavailable"
        ) from None


def metadata(db: Session, row: Attachment) -> s.AttachmentOut:
    result = s.AttachmentOut.model_validate(row)
    if row.uploaded_by:
        result.uploaded_by_name = db.scalar(
            select(Profile.name).where(Profile.id == row.uploaded_by)
        )
    return result


def request_upload(db: Session, user: Principal, data: s.AttachmentRequest) -> s.UploadTicket:
    permission(user, "attachments", "create")
    job_id, _ = record_access(db, user, data.entity_type, data.entity_id)
    if job_id:
        from app.services.job_rules import writable_job

        writable_job(db, job_id, "attachment")
    if data.job_id is not None and data.job_id != job_id:
        raise AppError(422, "JOB_MISMATCH", "The selected record does not belong to that job")
    name = data.file_name
    if (
        name in (".", "..")
        or any(c in name for c in "/\\")
        or any(ord(c) < 32 or ord(c) == 127 for c in name)
    ):
        raise AppError(
            422, "INVALID_FILE_NAME", "Use a plain file name without paths or control characters"
        )
    suffix = PurePath(name).suffix.lower()
    if TYPES.get(suffix) != data.content_type:
        raise AppError(
            422, "UNSUPPORTED_FILE", "File extension and allowed content type must match"
        )
    private_bucket()  # Fail before creating a reservation if storage is absent/public.
    uid = uuid4()
    row = Attachment(
        id=uid,
        entity_type=data.entity_type,
        entity_id=data.entity_id,
        job_id=job_id,
        file_name=name,
        storage_path=f"{data.entity_type}/{data.entity_id}/{uid}{suffix}",
        content_type=data.content_type,
        size_bytes=data.size_bytes,
        uploaded_by=user.profile.id,
        upload_status="pending",
    )
    db.add(row)
    db.flush()
    return s.UploadTicket(attachment=metadata(db, row), upload_url=f"/attachments/{uid}/content")


def get_attachment(
    db: Session, user: Principal, uid: UUID, action: str = "view", lock: bool = False
) -> tuple[Attachment, str]:
    permission(user, "attachments", action)
    row = db.get(Attachment, uid)
    if row is None:
        raise AppError(404, "NOT_FOUND", "Attachment not found")
    actual_job, module = record_access(db, user, row.entity_type, row.entity_id)
    if action != "view" and actual_job:
        from app.services.job_rules import writable_job

        writable_job(db, actual_job, "attachment")
    if lock:
        db.refresh(row, with_for_update=True)
    if actual_job != row.job_id:
        raise AppError(
            409, "INVALID_ATTACHMENT_LINK", "Attachment job association needs administrator review"
        )
    return row, module


def validate_content(content: bytes, content_type: str) -> None:
    valid = False
    if content_type == "application/pdf":
        valid = content.startswith(b"%PDF-")
    elif content_type == "image/png":
        valid = content.startswith(b"\x89PNG\r\n\x1a\n")
    elif content_type == "image/jpeg":
        valid = content.startswith(b"\xff\xd8\xff")
    elif content_type == "image/webp":
        valid = content.startswith(b"RIFF") and content[8:12] == b"WEBP"
    elif content_type in ("application/msword", "application/vnd.ms-excel"):
        valid = content.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
    elif content_type in (TYPES[".docx"], TYPES[".xlsx"]):
        try:
            with ZipFile(io.BytesIO(content)) as archive:
                names = set(archive.namelist())
                expected = (
                    "word/document.xml" if content_type == TYPES[".docx"] else "xl/workbook.xml"
                )
                valid = (
                    "[Content_Types].xml" in names
                    and expected in names
                    and sum(info.file_size for info in archive.infolist()) <= 100 * 1024 * 1024
                )
        except BadZipFile:
            valid = False
    if not valid:
        raise AppError(
            422, "FILE_CONTENT_MISMATCH", "File contents do not match the selected document type"
        )


def store_content(
    db: Session, user: Principal, uid: UUID, content: bytes, content_type: str
) -> s.AttachmentOut:
    row, _ = get_attachment(db, user, uid, "create", lock=True)
    if row.uploaded_by != user.profile.id:
        raise AppError(403, "FORBIDDEN", "Only the uploader may complete this upload")
    if row.archived_at:
        raise AppError(409, "ATTACHMENT_ARCHIVED", "This attachment is archived")
    if len(content) != row.size_bytes or len(content) > MAX_SIZE:
        raise AppError(422, "FILE_SIZE_MISMATCH", "File size does not match the upload request")
    if content_type != row.content_type:
        raise AppError(422, "FILE_CONTENT_MISMATCH", "Upload content type changed")
    validate_content(content, content_type)
    digest = hashlib.sha256(content).hexdigest()
    if row.upload_status == "ready":
        if row.content_sha256 == digest:
            return metadata(db, row)  # Safe retry after a lost response.
        raise AppError(409, "ALREADY_UPLOADED", "The stored document cannot be overwritten")
    if (datetime.now(timezone.utc) - row.created_at).total_seconds() > 1800:
        raise AppError(410, "UPLOAD_EXPIRED", "Select the file again to start a new upload")
    bucket = private_bucket()
    try:
        bucket.upload(
            row.storage_path,
            content,
            {"content-type": content_type, "upsert": "false", "cache-control": "0"},
        )
    except Exception:
        # A previous provider response may have been lost. Only an identical object
        # can complete this reservation; never overwrite or delete a stored object.
        try:
            identical = hashlib.sha256(bucket.download(row.storage_path)).hexdigest() == digest
        except Exception:
            identical = False
        if not identical:
            raise AppError(
                503, "UPLOAD_FAILED", "Storage upload failed. You can retry this file."
            ) from None
    row.upload_status = "ready"
    row.uploaded_at = datetime.now(timezone.utc)
    row.content_sha256 = digest
    db.flush()
    audit(
        db,
        "attachments",
        row.id,
        "ATTACHMENT_UPLOADED",
        user.profile.id,
        after={
            "file_name": row.file_name,
            "entity_type": row.entity_type,
            "entity_id": str(row.entity_id),
            "size_bytes": row.size_bytes,
        },
        job_id=row.job_id,
    )
    return metadata(db, row)


def list_attachments(
    db: Session, user: Principal, entity_type: str, entity_id: UUID, include_archived: bool = False
) -> list[s.AttachmentOut]:
    return attachment_rows(db, user, entity_type, entity_id, include_archived)[0]


def attachment_page(
    db: Session,
    user: Principal,
    entity_type: str,
    entity_id: UUID,
    include_archived: bool,
    p: ListParams,
) -> Page[s.AttachmentOut]:
    from app.schemas.admin import Page

    rows, total = attachment_rows(db, user, entity_type, entity_id, include_archived, p)
    return Page(items=rows, total=total, page=p.page, page_size=p.page_size)


def attachment_rows(
    db: Session,
    user: Principal,
    entity_type: str,
    entity_id: UUID,
    include_archived: bool,
    p: ListParams | None = None,
) -> tuple[list[s.AttachmentOut], int]:
    permission(user, "attachments")
    actual_job, _ = record_access(db, user, entity_type, entity_id)
    if include_archived:
        permission(user, "attachments", "delete")
    stmt = (
        select(Attachment, Profile.name)
        .outerjoin(Profile, Profile.id == Attachment.uploaded_by)
        .where(
            Attachment.entity_type == entity_type,
            Attachment.entity_id == entity_id,
            Attachment.upload_status == "ready",
            Attachment.job_id == actual_job,
        )
    )
    if not include_archived:
        stmt = stmt.where(Attachment.archived_at.is_(None))
    stmt = stmt.order_by(Attachment.created_at.desc(), Attachment.id)
    if p is not None:
        from app.repositories.phase2 import page_rows

        if p.q:
            stmt = stmt.where(Attachment.file_name.ilike(f"%{p.q}%"))
        rows, total = page_rows(db, stmt, p)
    else:
        rows = list(db.execute(stmt))
        total = len(rows)
    results = []
    for row, name in rows:
        result = s.AttachmentOut.model_validate(row)
        result.uploaded_by_name = name
        results.append(result)
    return results, total


def download(db: Session, user: Principal, uid: UUID, preview: bool = False) -> s.SignedDownload:
    row, _ = get_attachment(db, user, uid)
    if row.archived_at or row.upload_status != "ready":
        raise AppError(404, "NOT_FOUND", "Document is not available")
    if preview and row.content_type not in (
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/webp",
    ):
        raise AppError(
            422, "PREVIEW_UNSUPPORTED", "Download this file to open it in its application"
        )
    try:
        result = private_bucket().create_signed_url(
            row.storage_path, 120, {} if preview else {"download": row.file_name}
        )
        url = result.get("signedURL") or result.get("signedUrl") or result.get("signed_url")
        if not isinstance(url, str) or not url.startswith(
            settings.supabase_url.rstrip("/") + "/storage/v1/"
        ):
            raise ValueError("Invalid storage response")
        return s.SignedDownload(signed_url=url)
    except AppError:
        raise
    except Exception:
        raise AppError(
            503, "DOWNLOAD_FAILED", "Unable to create a secure document link. Please retry."
        ) from None


def archive(
    db: Session, user: Principal, uid: UUID, reason: str, restore: bool = False
) -> s.AttachmentOut:
    row, module = get_attachment(db, user, uid, "delete", lock=True)
    permission(user, module, "edit")
    if restore and row.archived_at is None:
        return metadata(db, row)
    if not restore and row.archived_at is not None:
        return metadata(db, row)
    row.archived_at = None if restore else datetime.now(timezone.utc)
    row.archived_by = None if restore else user.profile.id
    row.archive_reason = None if restore else reason
    db.flush()
    audit(
        db,
        "attachments",
        row.id,
        "ATTACHMENT_RESTORED" if restore else "ATTACHMENT_ARCHIVED",
        user.profile.id,
        after={"reason": reason, "file_name": row.file_name},
        job_id=row.job_id,
    )
    return metadata(db, row)


def contexts(db: Session, user: Principal, job_id: UUID) -> list[dict[str, str]]:
    permission(user, "attachments")
    record_access(db, user, "jobs", job_id)
    rows = [
        {
            "entity_type": "jobs",
            "entity_id": str(job_id),
            "label": "Job / customer order / PO documents",
            "module": "jobs",
        }
    ]

    def append(
        entity_type: str, records: Iterable[tuple[UUID, str] | Row[tuple[UUID, str]]], module: str
    ) -> None:
        rows.extend(
            {"entity_type": entity_type, "entity_id": str(uid), "label": label, "module": module}
            for uid, label in records
        )

    append(
        "job_tags",
        db.execute(
            select(JobTag.id, JobTag.tag_number)
            .where(JobTag.job_id == job_id, ~JobTag.is_deleted)
            .order_by(JobTag.tag_number)
        ),
        "jobs",
    )
    if "invoices.view" in user.permissions:
        append(
            "invoices",
            db.execute(
                select(Invoice.id, Invoice.invoice_number)
                .where(Invoice.job_id == job_id, ~Invoice.is_deleted)
                .order_by(Invoice.invoice_date.desc())
            ),
            "invoices",
        )
    if "procurement.view" in user.permissions:
        append(
            "purchase_orders",
            db.execute(
                select(PurchaseOrder.id, PurchaseOrder.po_number)
                .where(PurchaseOrder.job_id == job_id)
                .order_by(PurchaseOrder.po_number)
            ),
            "procurement",
        )
    if "stores.view" in user.permissions:
        append(
            "stock_transactions",
            [
                (row.id, f"{row.txn_type} / {row.grn_number or row.txn_date}")
                for row in db.scalars(
                    select(StockTransaction)
                    .where(StockTransaction.job_id == job_id)
                    .order_by(StockTransaction.txn_date.desc())
                )
            ],
            "stores",
        )
    if "quality.view" in user.permissions:
        append(
            "quality_inspections",
            [
                (uid, f"{tag} / {kind} / {when}")
                for uid, tag, kind, when in db.execute(
                    select(
                        QualityInspection.id,
                        JobTag.tag_number,
                        QualityInspection.inspection_type,
                        QualityInspection.call_raised_date,
                    )
                    .join(JobTag, JobTag.id == QualityInspection.job_tag_id)
                    .where(JobTag.job_id == job_id, ~JobTag.is_deleted)
                    .order_by(QualityInspection.call_raised_date.desc())
                )
            ],
            "quality",
        )
    return rows


def tag_has_documents(db: Session, tag_id: UUID) -> bool:
    inspections = select(QualityInspection.id).where(QualityInspection.job_tag_id == tag_id)
    return (
        db.scalar(
            select(Attachment.id)
            .where(
                Attachment.upload_status == "ready",
                ((Attachment.entity_type == "job_tags") & (Attachment.entity_id == tag_id))
                | (
                    (Attachment.entity_type == "quality_inspections")
                    & Attachment.entity_id.in_(inspections)
                ),
            )
            .limit(1)
        )
        is not None
    )


register_tag_reference_check(tag_has_documents)
