from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

EntityType = Literal[
    "jobs", "job_tags", "invoices", "purchase_orders", "stock_transactions", "quality_inspections"
]


class AttachmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    entity_type: EntityType
    entity_id: UUID
    job_id: UUID | None = None
    file_name: str = Field(min_length=1, max_length=180)
    content_type: str
    size_bytes: int = Field(gt=0, le=20971520)


class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    entity_type: str
    entity_id: UUID
    job_id: UUID | None
    file_name: str
    content_type: str
    size_bytes: int
    uploaded_by: UUID | None
    uploaded_by_name: str | None = None
    created_at: datetime
    updated_at: datetime
    uploaded_at: datetime | None
    upload_status: str
    archived_at: datetime | None
    archive_reason: str | None


class UploadTicket(BaseModel):
    attachment: AttachmentOut
    upload_url: str
    expires_in: int = 1800


class SignedDownload(BaseModel):
    signed_url: str
    expires_in: int = 120


class ArchiveReason(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    reason: str = Field(min_length=3, max_length=1000)
