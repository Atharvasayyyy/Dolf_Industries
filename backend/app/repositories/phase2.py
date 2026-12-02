from datetime import date
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.phase2 import ProductionUpdate
from app.repositories.admin import paginate
from app.utils.pagination import ListParams


def daily_updates(db: Session, tag_id: UUID, params: ListParams,
                  date_from: date | None, date_to: date | None) -> tuple[list[ProductionUpdate], int]:
    stmt = select(ProductionUpdate).where(ProductionUpdate.job_tag_id == tag_id)
    if date_from:
        stmt = stmt.where(ProductionUpdate.update_date >= date_from)
    if date_to:
        stmt = stmt.where(ProductionUpdate.update_date <= date_to)
    return paginate(db,stmt,ProductionUpdate,params,{'update_date'})
