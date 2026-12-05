from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.phase3 import MaterialConsumption


class S(BaseModel):
    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True, extra="forbid")


class TagIdentity(S):
    id: UUID
    tag_number: str
    item_description: str | None
    quantity: Decimal


class SupplierIn(S):
    name: str = Field(min_length=1)
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    is_active: bool = True


class SupplierOut(SupplierIn):
    id: UUID
    created_at: datetime
    updated_at: datetime


class MaterialIn(S):
    name: str = Field(min_length=1)
    specification: str = ""
    make: str = ""
    unit_of_measure: str = Field(min_length=1)
    default_rate: Decimal = Field(ge=0, default=Decimal(0))


class MaterialOut(MaterialIn):
    id: UUID
    created_at: datetime
    updated_at: datetime


class POItemIn(S):
    material_id: UUID | None = None
    item_description: str | None = None
    quantity: Decimal = Field(gt=0)
    item_rate: Decimal = Field(ge=0)


class POItemOut(POItemIn):
    id: UUID
    purchase_order_id: UUID
    created_at: datetime
    updated_at: datetime
    received_qty: Decimal = Decimal(0)
    pending_qty: Decimal = Decimal(0)
    total_amount: Decimal = Decimal(0)
    material_name: str | None = None
    unit_of_measure: str | None = None


class POIn(S):
    po_number: str = Field(min_length=1)
    po_date: date
    supplier_id: UUID
    job_id: UUID | None = None
    delivery_date: date | None = None
    delivery_terms: str | None = None
    payment_terms: str | None = None
    insurance_scope: str | None = None
    test_certificate_required: bool = False
    notes: str | None = None
    items: list[POItemIn] = Field(default_factory=list)


class POOut(S):
    id: UUID
    po_number: str
    po_date: date
    supplier_id: UUID
    job_id: UUID | None
    delivery_date: date | None
    delivery_terms: str | None
    payment_terms: str | None
    insurance_scope: str | None
    test_certificate_required: bool
    status: str
    notes: str | None
    created_at: datetime
    updated_at: datetime
    supplier_name: str | None = None
    job_number: str | None = None
    total_amount: Decimal = Decimal(0)
    received_quantity: Decimal = Decimal(0)
    pending_quantity: Decimal = Decimal(0)
    items: list[POItemOut] = Field(default_factory=list)


class InwardIn(S):
    material_id: UUID
    txn_date: date
    received_qty: Decimal = Field(gt=0)
    accepted_qty: Decimal = Field(ge=0)
    rejected_qty: Decimal = Field(ge=0)
    rejection_reason: str | None = None
    purchase_order_id: UUID | None = None
    po_number_text: str | None = None
    po_date: date | None = None
    make: str | None = None
    tc_available: bool = False
    expiry_date: date | None = None
    incoming_inspection: str | None = None
    grn_number: str = Field(min_length=1)
    job_id: UUID | None = None


class OutwardIn(S):
    material_id: UUID
    job_id: UUID
    txn_date: date
    issued_qty: Decimal = Field(gt=0)
    received_by: str = Field(min_length=1)
    issue_department: Literal["production", "por", "site"]
    balance_returned: bool = False


class AdjustmentIn(S):
    material_id: UUID
    txn_date: date
    adjustment_qty: Decimal
    reason: str = Field(min_length=1)


class StockOut(S):
    id: UUID
    txn_type: str
    material_id: UUID
    job_id: UUID | None
    txn_date: date
    accepted_qty: Decimal | None
    issued_qty: Decimal | None
    adjustment_qty: Decimal | None
    grn_number: str | None
    created_at: datetime
    updated_at: datetime
    material_name: str | None = None
    job_number: str | None = None
    unit_of_measure: str | None = None


class BalanceOut(S):
    material_id: UUID
    job_id: UUID | None
    balance: Decimal
    material_name: str | None = None
    unit_of_measure: str | None = None


class PlanIn(S):
    drawing_available: bool = False
    drawing_received_date: date | None = None
    all_materials_available: bool = False
    material_remarks: str | None = None
    planned_start_date: date | None = None
    actual_start_date: date | None = None
    manufacturing_days: int | None = Field(default=None, ge=0)
    planned_completion_date: date | None = None
    expected_completion_date: date | None = None
    status: str = "not_taken_up"
    stage_days: dict[UUID, Decimal] = Field(default_factory=dict)

    @model_validator(mode="after")
    def completion_dates(self) -> Self:
        for name in ("planned_completion_date", "expected_completion_date"):
            completion = getattr(self, name)
            if self.planned_start_date and completion and completion < self.planned_start_date:
                raise ValueError(f"{name} must be on or after planned_start_date")
        return self


class PlanOut(PlanIn):
    id: UUID
    job_tag_id: UUID
    created_at: datetime
    updated_at: datetime


class StageOut(S):
    id: UUID
    job_tag_id: UUID
    stage_template_id: UUID
    planned_days: Decimal
    status: str
    completed_at: datetime | None
    name: str | None = None
    sequence: int | None = None


class StageUpdate(S):
    status: Literal["pending", "in_progress", "done"]
    planned_days: Decimal | None = None


class DailyUpdateIn(S):
    update_date: date
    stage_template_id: UUID | None = None
    manufacturing_team: str | None = None
    current_status: str
    progress_note: str | None = None
    delay_reason: str | None = None
    inspection_call_date: date | None = None
    inspection_status: str | None = None


class DailyUpdateOut(DailyUpdateIn):
    id: UUID
    job_tag_id: UUID
    created_at: datetime
    updated_at: datetime


class InspectionIn(S):
    inspection_type: Literal["nozzle_orientation", "in_process", "final"]
    call_raised_date: date
    call_done_date: date | None = None
    result: Literal["pending", "passed", "failed"] = "pending"
    remarks: str | None = None
    inspected_by: str | None = None


class InspectionOut(InspectionIn):
    id: UUID
    job_tag_id: UUID
    created_at: datetime
    updated_at: datetime


class ClearanceOut(S):
    id: UUID
    job_tag_id: UUID
    cleared: bool
    cleared_by: UUID | None
    cleared_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ProductionRollup(S):
    job_id: UUID
    job_number: str | None = None
    customer_name: str | None = None
    status: str
    current_stage: str | None
    material_consumed: Decimal | None
    material_consumption: list[MaterialConsumption] = Field(default_factory=list)
    days_since_started: int | None


class StageTemplateIn(S):
    name: str = Field(min_length=1)
    sequence: int = Field(ge=1)
    is_active: bool = True


class StageTemplateOut(StageTemplateIn):
    id: UUID
    created_at: datetime
    updated_at: datetime


class JobIdentity(S):
    id: UUID
    job_number: str
    customer_name: str


class QualityTag(S):
    id: UUID
    tag_number: str


class QualityRow(S):
    job: JobIdentity
    tag: QualityTag
    inspections: list[InspectionOut]
    clearance: ClearanceOut | None
