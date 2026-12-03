"""Canonical global balance: accepted receipts - issues + signed adjustments."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Select, case, func, select
from sqlalchemy.orm import Session

from app.models.phase2 import StockTransaction as Tx


def balances_query() -> Select[tuple[UUID, Decimal, datetime]]:
    movement = case(
        (Tx.txn_type == "inward", func.coalesce(Tx.accepted_qty, 0)),
        (Tx.txn_type == "outward", -func.coalesce(Tx.issued_qty, 0)),
        else_=func.coalesce(Tx.adjustment_qty, 0),
    )
    return select(
        Tx.material_id,
        func.sum(movement).label("balance"),
        func.max(Tx.created_at).label("last_movement"),
    ).group_by(Tx.material_id)


def balance(db: Session, material_id: UUID) -> Decimal:
    rows = balances_query().where(Tx.material_id == material_id).subquery()
    return Decimal(db.scalar(select(rows.c.balance)) or 0)
