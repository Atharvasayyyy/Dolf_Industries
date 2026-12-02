from datetime import date
from typing import TypeVar
from uuid import UUID

from sqlalchemy import Row, Select, func, select
from sqlalchemy.orm import Session

from app.models.phase2 import ProductionUpdate
from app.repositories.admin import paginate
from app.utils.pagination import ListParams

RowType = TypeVar("RowType", bound=tuple[object, ...])


def page_rows(
    db: Session, stmt: Select[RowType], params: ListParams
) -> tuple[list[Row[RowType]], int]:
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.execute(
        stmt.offset((params.page - 1) * params.page_size).limit(params.page_size)
    ).all()
    return list(rows), total


def daily_updates(
    db: Session, tag_id: UUID, params: ListParams, date_from: date | None, date_to: date | None
) -> tuple[list[ProductionUpdate], int]:
    stmt = select(ProductionUpdate).where(ProductionUpdate.job_tag_id == tag_id)
    if date_from:
        stmt = stmt.where(ProductionUpdate.update_date >= date_from)
    if date_to:
        stmt = stmt.where(ProductionUpdate.update_date <= date_to)
    return paginate(db, stmt, ProductionUpdate, params, {"update_date"})
