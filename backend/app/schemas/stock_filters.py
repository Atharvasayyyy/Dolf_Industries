from datetime import date
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class StockFilters(BaseModel):
    q: str = Field(default="", max_length=200)
    txn_type: Literal["inward", "outward", "adjustment"] | None = None
    job_id: UUID | None = None
    material_id: UUID | None = None
    date_from: date | None = None
    date_to: date | None = None

    @model_validator(mode="after")
    def valid_range(self) -> Self:
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("Start date must be on or before end date")
        return self
