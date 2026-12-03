from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    JsonValue,
    StringConstraints,
    field_validator,
)

Name = Annotated[str, StringConstraints(min_length=1, max_length=200, strip_whitespace=True)]
Money = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2)]
Quantity = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3)]
Status = Literal["active", "hold", "completed", "cancelled"]
T = TypeVar("T")


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True, extra="forbid")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int
    summary: dict[str, int | str] | None = None


class RecordOut(Schema):
    id: UUID
    created_at: datetime
    updated_at: datetime


class PermissionOut(RecordOut):
    module: str
    action: str


class RoleIn(Schema):
    name: Name
    description: str | None = None
    permission_ids: list[UUID] = []


class RoleOut(RecordOut):
    name: str
    description: str | None
    is_system: bool
    permission_ids: list[UUID] = []
    assigned_user_count: int = 0


class UserIn(Schema):
    name: Name
    email: EmailStr
    password: Annotated[str, Field(min_length=12, max_length=128)]
    role_id: UUID


class UserUpdate(Schema):
    name: Name
    role_id: UUID
    is_active: bool


class PasswordIn(Schema):
    password: Annotated[str, Field(min_length=12, max_length=128)]


class UserOut(RecordOut):
    name: str
    email: str
    role_id: UUID
    is_active: bool
    role_name: str | None = None
    is_super_admin: bool = False
    is_last_active_super_admin: bool = False


class RoleChoice(Schema):
    id: UUID
    name: str
    is_system: bool


class Me(UserOut):
    role: RoleOut
    permissions: list[str]


class CustomerIn(Schema):
    name: Name
    address: str | None = None
    contact_person: str | None = None
    phone: Annotated[str, Field(max_length=40)] | None = None
    email: EmailStr | None = None


class CustomerOut(CustomerIn, RecordOut):
    pass


class TagIn(Schema):
    tag_number: Name
    item_description: str | None = None
    quantity: Quantity
    item_rate: Money


class TagOut(TagIn, RecordOut):
    job_id: UUID


class InvoiceIn(Schema):
    invoice_number: Name
    invoice_date: date
    amount: Money
    notes: str | None = None


class InvoiceOut(InvoiceIn, RecordOut):
    job_id: UUID


class JobIn(Schema):
    job_number: str = Field(default="", validate_default=True)

    @field_validator("job_number", mode="before")
    @classmethod
    def manual_job_number(cls, value: object) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Job Number is required")
        return value.strip()

    customer_id: UUID
    po_number: str | None = None
    po_date: date | None = None
    po_value: Money = Decimal(0)
    delivery_date: date | None = None
    delivery_terms: str | None = None
    payment_terms: str | None = None
    insurance_scope: str | None = None
    penalty_clause: str | None = None
    ld: str | None = None
    ld_terms: str | None = None
    notes: str | None = None


class JobCreate(JobIn):
    tags: list[TagIn] = []


class JobOut(JobIn, RecordOut):
    status: Status
    dispatched_at: datetime | None
    completed_at: datetime | None
    delayed: bool
    customer_name: str


class JobDetail(JobOut):
    tags: list[TagOut]
    invoices: list[InvoiceOut]


class StatusIn(Schema):
    status: Status
    reopen: bool = False
    override_reason: Annotated[str, Field(min_length=3, max_length=2000)] | None = None


class AuditOut(RecordOut):
    table_name: str
    record_id: UUID
    job_id: UUID | None
    actor_id: UUID | None
    action: str
    before_data: dict[str, JsonValue] | None
    after_data: dict[str, JsonValue] | None


class Overview(Schema):
    total: int
    active: int
    hold: int
    delayed: int
    completed: int
    active_order_value: Decimal
    due_this_month: int = 0
    due_next_month: int = 0
    due_after_next_month: int = 0
    not_taken_up: int = 0
    planned: int = 0
    in_production: int = 0
    recent_jobs: list[JobOut]


class Message(Schema):
    message: str


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: object = None


class ErrorResponse(BaseModel):
    error: ErrorDetail
