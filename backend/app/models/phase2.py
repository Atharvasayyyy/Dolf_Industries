from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, Text, false
from sqlalchemy.orm import Mapped, mapped_column

from app.models.entities import Record


class Supplier(Record):
    __tablename__ = "suppliers"
    name: Mapped[str] = mapped_column(Text)
    contact_person: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)
    email: Mapped[str | None] = mapped_column(Text)
    address: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Material(Record):
    __tablename__ = "materials"
    name: Mapped[str] = mapped_column(Text)
    specification: Mapped[str] = mapped_column(Text)
    make: Mapped[str] = mapped_column(Text)
    unit_of_measure: Mapped[str] = mapped_column(Text)
    default_rate: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal(0))


class PurchaseOrder(Record):
    __tablename__ = "purchase_orders"
    po_number: Mapped[str] = mapped_column(Text)
    po_date: Mapped[date] = mapped_column(Date)
    supplier_id: Mapped[UUID] = mapped_column(ForeignKey("suppliers.id"))
    job_id: Mapped[UUID | None] = mapped_column(ForeignKey("jobs.id"))
    delivery_date: Mapped[date | None] = mapped_column(Date)
    delivery_terms: Mapped[str | None] = mapped_column(Text)
    payment_terms: Mapped[str | None] = mapped_column(Text)
    insurance_scope: Mapped[str | None] = mapped_column(Text)
    test_certificate_required: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false()
    )
    status: Mapped[str] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)


class PurchaseOrderItem(Record):
    __tablename__ = "purchase_order_items"
    purchase_order_id: Mapped[UUID] = mapped_column(ForeignKey("purchase_orders.id"))
    material_id: Mapped[UUID | None] = mapped_column(ForeignKey("materials.id"))
    item_description: Mapped[str | None] = mapped_column(Text)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    item_rate: Mapped[Decimal] = mapped_column(Numeric(14, 2))


class StockTransaction(Record):
    __tablename__ = "stock_transactions"
    txn_type: Mapped[str] = mapped_column(Text)
    material_id: Mapped[UUID] = mapped_column(ForeignKey("materials.id"))
    job_id: Mapped[UUID | None] = mapped_column(ForeignKey("jobs.id"))
    txn_date: Mapped[date] = mapped_column(Date)
    purchase_order_id: Mapped[UUID | None] = mapped_column(ForeignKey("purchase_orders.id"))
    po_number_text: Mapped[str | None] = mapped_column(Text)
    po_date: Mapped[date | None] = mapped_column(Date)
    make: Mapped[str | None] = mapped_column(Text)
    received_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    accepted_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    rejected_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    rejection_reason: Mapped[str | None] = mapped_column(Text)
    tc_available: Mapped[bool | None] = mapped_column(Boolean)
    expiry_date: Mapped[date | None] = mapped_column(Date)
    incoming_inspection: Mapped[str | None] = mapped_column(Text)
    grn_number: Mapped[str | None] = mapped_column(Text)
    issued_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    received_by: Mapped[str | None] = mapped_column(Text)
    issue_department: Mapped[str | None] = mapped_column(Text)
    balance_returned: Mapped[bool | None] = mapped_column(Boolean)
    adjustment_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    reason: Mapped[str | None] = mapped_column(Text)


class ProductionStageTemplate(Record):
    __tablename__ = "production_stage_templates"
    name: Mapped[str] = mapped_column(Text)
    sequence: Mapped[int] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(Boolean)


class ProductionPlan(Record):
    __tablename__ = "production_plans"
    job_tag_id: Mapped[UUID] = mapped_column(ForeignKey("job_tags.id"))
    drawing_available: Mapped[bool] = mapped_column(Boolean)
    drawing_received_date: Mapped[date | None] = mapped_column(Date)
    all_materials_available: Mapped[bool] = mapped_column(Boolean)
    material_remarks: Mapped[str | None] = mapped_column(Text)
    planned_start_date: Mapped[date | None] = mapped_column(Date)
    actual_start_date: Mapped[date | None] = mapped_column(Date)
    manufacturing_days: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    planned_completion_date: Mapped[date | None] = mapped_column(Date)
    expected_completion_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(Text)


class ProductionTagStage(Record):
    __tablename__ = "production_tag_stages"
    job_tag_id: Mapped[UUID] = mapped_column(ForeignKey("job_tags.id"))
    stage_template_id: Mapped[UUID] = mapped_column(ForeignKey("production_stage_templates.id"))
    planned_days: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    status: Mapped[str] = mapped_column(Text)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProductionUpdate(Record):
    __tablename__ = "production_updates"
    job_tag_id: Mapped[UUID] = mapped_column(ForeignKey("job_tags.id"))
    update_date: Mapped[date] = mapped_column(Date)
    stage_template_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("production_stage_templates.id")
    )
    manufacturing_team: Mapped[str | None] = mapped_column(Text)
    current_status: Mapped[str] = mapped_column(Text)
    progress_note: Mapped[str | None] = mapped_column(Text)
    delay_reason: Mapped[str | None] = mapped_column(Text)
    inspection_call_date: Mapped[date | None] = mapped_column(Date)
    inspection_status: Mapped[str | None] = mapped_column(Text)


class QualityInspection(Record):
    __tablename__ = "quality_inspections"
    job_tag_id: Mapped[UUID] = mapped_column(ForeignKey("job_tags.id"))
    inspection_type: Mapped[str] = mapped_column(Text)
    call_raised_date: Mapped[date] = mapped_column(Date)
    call_done_date: Mapped[date | None] = mapped_column(Date)
    result: Mapped[str] = mapped_column(Text)
    remarks: Mapped[str | None] = mapped_column(Text)
    inspected_by: Mapped[str | None] = mapped_column(Text)


class FinalClearance(Record):
    __tablename__ = "final_clearances"
    job_tag_id: Mapped[UUID] = mapped_column(ForeignKey("job_tags.id"))
    cleared: Mapped[bool] = mapped_column(Boolean)
    cleared_by: Mapped[UUID | None] = mapped_column(ForeignKey("profiles.id"))
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Attachment(Record):
    __tablename__ = "attachments"
    entity_type: Mapped[str] = mapped_column(Text)
    entity_id: Mapped[UUID]
    job_id: Mapped[UUID | None] = mapped_column(ForeignKey("jobs.id"))
    file_name: Mapped[str] = mapped_column(Text)
    storage_path: Mapped[str] = mapped_column(Text)
    content_type: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(Integer)
    uploaded_by: Mapped[UUID | None] = mapped_column(ForeignKey("profiles.id"))
    upload_status: Mapped[str] = mapped_column(Text, default="pending")
    uploaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    content_sha256: Mapped[str | None] = mapped_column(Text)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    archived_by: Mapped[UUID | None] = mapped_column(ForeignKey("profiles.id"))
    archive_reason: Mapped[str | None] = mapped_column(Text)
