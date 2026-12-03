"""Remove fields belonging to modules outside the caller's read scope."""

from typing import cast

from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, JsonValue

from app.deps.auth import Principal

INVOICE_FIELDS = {"invoiced_total", "invoice_count", "balance_not_invoiced"}
MATERIAL_FIELDS = {"material_consumption", "material_consumed"}
PRODUCTION_FIELDS = {
    "current_stages",
    "current_stage",
    "days_since_started",
    "progress_percent",
    "stages_total",
    "stages_done",
    "production_state",
}
PRODUCTION_SECTIONS = {
    "not_taken_up",
    "planned",
    "in_production",
    "production_finished",
    "completed_last_month_dispatched",
    "completed_this_month",
    "production_status",
    "stage_distribution",
    "in_progress",
    "last_month_completed_dispatched",
    "this_month_completed_dispatched",
}


def forbidden_fields(user: Principal) -> set[str]:
    denied = set()
    if not {"invoices.view", "accounts.view"} & user.permissions:
        denied |= INVOICE_FIELDS
    if "stores.view" not in user.permissions:
        denied |= MATERIAL_FIELDS
    if "production.view" not in user.permissions:
        denied |= PRODUCTION_FIELDS | PRODUCTION_SECTIONS
    return denied


def readable_payload(value: object, user: Principal) -> JsonValue:
    denied = forbidden_fields(user)

    def clean(item: JsonValue) -> JsonValue:
        if isinstance(item, list):
            return [clean(child) for child in item]
        if isinstance(item, dict):
            return {
                key: (
                    []
                    if key in {"all_jobs", "recent_jobs", "jobs"}
                    and "jobs.view" not in user.permissions
                    else clean(child)
                )
                for key, child in item.items()
                if key not in denied
            }
        return item

    return clean(cast(JsonValue, jsonable_encoder(value)))


def readable_record(value: BaseModel, user: Principal) -> dict[str, JsonValue]:
    result = readable_payload(value, user)
    assert isinstance(result, dict)
    return result
