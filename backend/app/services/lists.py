"""Bounded, batched operational lists. No queries inside result-row loops."""

from collections import defaultdict
from datetime import date
from decimal import Decimal
from typing import TypeVar
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql.selectable import Subquery

from app.models.entities import Customer, Job, JobTag, Record
from app.models.phase2 import (
    FinalClearance,
    Material,
    ProductionPlan,
    PurchaseOrder,
    PurchaseOrderItem,
    QualityInspection,
    StockTransaction,
    Supplier,
)
from app.repositories.admin import paginate
from app.repositories.phase2 import page_rows
from app.repositories.stock import balances_query
from app.schemas import phase2 as s
from app.schemas.admin import Page
from app.services.management import management_snapshot
from app.utils.pagination import ListParams

RecordType = TypeVar("RecordType", bound=Record)
OutputType = TypeVar("OutputType", bound=BaseModel)


def record_page(
    db: Session,
    stmt: Select[tuple[RecordType]],
    model: type[RecordType],
    p: ListParams,
    output: type[OutputType],
    allowed: set[str] | None = None,
) -> Page[OutputType]:
    rows, total = paginate(db, stmt, model, p, allowed or set())
    return Page(
        items=[output.model_validate(row) for row in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


def suppliers(db: Session, p: ListParams) -> Page[s.SupplierOut]:
    rows, total = paginate(
        db,
        select(Supplier).where(
            or_(
                Supplier.name.ilike(f"%{p.q}%"),
                Supplier.email.ilike(f"%{p.q}%"),
                Supplier.phone.ilike(f"%{p.q}%"),
            )
        ),
        Supplier,
        p,
        {"name"},
    )
    return Page(
        items=[s.SupplierOut.model_validate(row) for row in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


def materials(db: Session, p: ListParams) -> Page[s.MaterialOut]:
    rows, total = paginate(
        db,
        select(Material).where(
            or_(
                Material.name.ilike(f"%{p.q}%"),
                Material.specification.ilike(f"%{p.q}%"),
                Material.make.ilike(f"%{p.q}%"),
            )
        ),
        Material,
        p,
        {"name"},
    )
    return Page(
        items=[s.MaterialOut.model_validate(row) for row in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


def po_outputs(db: Session, orders: list[PurchaseOrder]) -> list[s.POOut]:
    ids = [order.id for order in orders]
    suppliers_by_id = {
        row.id: row.name
        for row in db.scalars(
            select(Supplier).where(Supplier.id.in_([order.supplier_id for order in orders]))
        )
    }
    jobs = {
        row.id: row.job_number
        for row in db.scalars(
            select(Job).where(Job.id.in_([order.job_id for order in orders if order.job_id]))
        )
    }
    lines = defaultdict(list)
    material_details = {}
    for line, material in db.execute(
        select(PurchaseOrderItem, Material)
        .outerjoin(Material, Material.id == PurchaseOrderItem.material_id)
        .where(PurchaseOrderItem.purchase_order_id.in_(ids))
        .order_by(PurchaseOrderItem.created_at, PurchaseOrderItem.id)
    ):
        lines[line.purchase_order_id].append(line)
        material_details[line.id] = material
    remaining = {
        (po, material): qty
        for po, material, qty in db.execute(
            select(
                StockTransaction.purchase_order_id,
                StockTransaction.material_id,
                func.sum(StockTransaction.accepted_qty),
            )
            .where(
                StockTransaction.purchase_order_id.in_(ids), StockTransaction.txn_type == "inward"
            )
            .group_by(StockTransaction.purchase_order_id, StockTransaction.material_id)
        )
    }
    result = []
    for order in orders:
        items = []
        for line in lines[order.id]:
            key = (order.id, line.material_id)
            received = min(line.quantity, remaining.get(key, Decimal(0)))
            remaining[key] = remaining.get(key, Decimal(0)) - received
            items.append(
                s.POItemOut.model_validate(line).model_copy(
                    update={
                        "material_name": material_details[line.id].name if material_details[line.id] else None,
                        "unit_of_measure": material_details[line.id].unit_of_measure if material_details[line.id] else None,
                        "received_qty": received,
                        "pending_qty": max(line.quantity - received, Decimal(0)),
                        "total_amount": line.quantity * line.item_rate,
                    }
                )
            )
        values = {key: getattr(order, key) for key in s.POOut.model_fields if hasattr(order, key)}
        result.append(
            s.POOut(
                **values,
                items=items,
                supplier_name=suppliers_by_id.get(order.supplier_id),
                job_number=jobs.get(order.job_id) if order.job_id else None,
                total_amount=sum((line.total_amount for line in items), Decimal(0)),
                received_quantity=sum((line.received_qty for line in items), Decimal(0)),
                pending_quantity=sum((line.pending_qty for line in items), Decimal(0)),
            )
        )
    return result


def purchase_orders(db: Session, p: ListParams, expected_only: bool = False) -> Page[s.POOut]:
    stmt = (
        select(PurchaseOrder)
        .join(Supplier, Supplier.id == PurchaseOrder.supplier_id)
        .outerjoin(Job, Job.id == PurchaseOrder.job_id)
    )
    if p.q:
        stmt = stmt.where(
            or_(
                PurchaseOrder.po_number.ilike(f"%{p.q}%"),
                Supplier.name.ilike(f"%{p.q}%"),
                Job.job_number.ilike(f"%{p.q}%"),
            )
        )
    if expected_only:
        stmt = stmt.where(
            PurchaseOrder.status.in_(("open", "partially_received")),
            PurchaseOrder.delivery_date.is_not(None),
        )
        # Filter before pagination so totals and visible expected deliveries agree.
        p = ListParams(page=p.page, page_size=p.page_size, q=p.q, sort="delivery_date:asc")
    rows, total = paginate(db, stmt, PurchaseOrder, p, {"po_number", "po_date", "status", "delivery_date"})
    summary: dict[str, int | str] = {
        status: count
        for status, count in db.execute(
            stmt.with_only_columns(PurchaseOrder.status, func.count()).group_by(
                PurchaseOrder.status
            )
        ).all()
    }
    ordered = (
        select(
            PurchaseOrderItem.purchase_order_id,
            PurchaseOrderItem.material_id,
            func.sum(PurchaseOrderItem.quantity).label("qty"),
        )
        .group_by(PurchaseOrderItem.purchase_order_id, PurchaseOrderItem.material_id)
        .subquery()
    )
    received = (
        select(
            StockTransaction.purchase_order_id,
            StockTransaction.material_id,
            func.sum(StockTransaction.accepted_qty).label("qty"),
        )
        .where(StockTransaction.txn_type == "inward")
        .group_by(StockTransaction.purchase_order_id, StockTransaction.material_id)
        .subquery()
    )
    pending = db.scalar(
        select(func.sum(func.greatest(ordered.c.qty - func.coalesce(received.c.qty, 0), 0)))
        .select_from(ordered)
        .outerjoin(
            received,
            (received.c.purchase_order_id == ordered.c.purchase_order_id)
            & (received.c.material_id == ordered.c.material_id),
        )
        .where(ordered.c.purchase_order_id.in_(stmt.with_only_columns(PurchaseOrder.id)))
    ) or Decimal(0)
    summary["pending_quantity"] = str(pending)
    return Page(
        items=po_outputs(db, rows), total=total, page=p.page, page_size=p.page_size, summary=summary
    )


def stock(db: Session, p: ListParams) -> Page[s.BalanceOut]:
    balance = balances_query().subquery()
    stmt = select(Material.id, balance.c.balance, Material.name, Material.unit_of_measure).join(
        balance, balance.c.material_id == Material.id
    )
    if p.q:
        stmt = stmt.where(Material.name.ilike(f"%{p.q}%"))
    rows, total = page_rows(db, stmt.order_by(Material.name, Material.id), p)
    selected = stmt.subquery()
    summary = db.execute(
        select(
            func.coalesce(func.sum(selected.c.balance), 0).label("total_stock"),
            func.count().filter(selected.c.balance <= 0).label("low_stock"),
        )
    ).one()
    return Page(
        items=[
            s.BalanceOut(
                material_id=uid, job_id=None, balance=qty, material_name=name, unit_of_measure=unit
            )
            for uid, qty, name, unit in rows
        ],
        total=total,
        page=p.page,
        page_size=p.page_size,
        summary={
            **{key: str(value) for key, value in summary._mapping.items()},
            "materials": str(db.scalar(select(func.count()).select_from(Material)) or 0),
        },
    )


def transactions_query(
    q: str = "",
    txn_type: str | None = None,
    job_id: UUID | None = None,
    material_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> Select[tuple[StockTransaction]]:
    stmt = (
        select(StockTransaction)
        .join(Material, Material.id == StockTransaction.material_id)
        .outerjoin(Job, Job.id == StockTransaction.job_id)
    )
    if q:
        stmt = stmt.where(
            or_(
                Material.name.ilike(f"%{q}%"),
                Job.job_number.ilike(f"%{q}%"),
                StockTransaction.grn_number.ilike(f"%{q}%"),
            )
        )
    if txn_type:
        stmt = stmt.where(StockTransaction.txn_type == txn_type)
    if job_id:
        stmt = stmt.where(StockTransaction.job_id == job_id)
    if material_id:
        stmt = stmt.where(StockTransaction.material_id == material_id)
    if date_from:
        stmt = stmt.where(StockTransaction.txn_date >= date_from)
    if date_to:
        stmt = stmt.where(StockTransaction.txn_date <= date_to)
    return stmt


def transactions(
    db: Session,
    p: ListParams,
    txn_type: str | None = None,
    job_id: UUID | None = None,
    material_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> Page[s.StockOut]:
    rows, total = paginate(
        db,
        transactions_query(p.q, txn_type, job_id, material_id, date_from, date_to),
        StockTransaction,
        p,
        {"txn_date", "txn_type"},
    )
    materials = {
        row.id: row
        for row in db.scalars(
            select(Material).where(Material.id.in_([row.material_id for row in rows]))
        )
    }
    jobs = {
        row.id: row.job_number
        for row in db.scalars(
            select(Job).where(Job.id.in_([row.job_id for row in rows if row.job_id]))
        )
    }
    counts: dict[str, int | str] = {
        kind: count
        for kind, count in db.execute(
            transactions_query(p.q, txn_type, job_id, material_id, date_from, date_to)
            .with_only_columns(StockTransaction.txn_type, func.count())
            .group_by(StockTransaction.txn_type)
        ).all()
    }
    return Page(
        items=[
            s.StockOut.model_validate(row).model_copy(
                update={
                    "material_name": materials[row.material_id].name,
                    "unit_of_measure": materials[row.material_id].unit_of_measure,
                    "job_number": jobs.get(row.job_id) if row.job_id else None,
                }
            )
            for row in rows
        ],
        total=total,
        page=p.page,
        page_size=p.page_size,
        summary=counts,
    )


def production_states() -> Subquery:
    state = case(
        (func.bool_or(ProductionPlan.status == "in_production"), "in_production"),
        (func.bool_or(ProductionPlan.status == "planned"), "planned"),
        (
            func.bool_and(func.coalesce(ProductionPlan.status, "not_taken_up") == "completed"),
            "completed",
        ),
        else_="not_taken_up",
    )
    return (
        select(JobTag.job_id, state.label("state"))
        .outerjoin(ProductionPlan, ProductionPlan.job_tag_id == JobTag.id)
        .where(~JobTag.is_deleted)
        .group_by(JobTag.job_id)
        .subquery()
    )


def production_jobs(
    db: Session, p: ListParams, board: str | None = None
) -> Page[s.ProductionRollup]:
    states = production_states()
    state = func.coalesce(states.c.state, "not_taken_up")
    stmt = (
        select(Job)
        .join(Customer, Customer.id == Job.customer_id)
        .outerjoin(states, states.c.job_id == Job.id)
    )
    if p.q:
        stmt = stmt.where(or_(Job.job_number.ilike(f"%{p.q}%"), Customer.name.ilike(f"%{p.q}%")))
    counts: dict[str, int | str] = {
        str(kind): int(count)
        for kind, count in db.execute(stmt.with_only_columns(state, func.count()).group_by(state))
    }
    if board and board != "all":
        stmt = stmt.where(state == board)
    jobs, total = paginate(db, stmt, Job, p, {"job_number", "delivery_date", "status"})
    snapshot = management_snapshot(db, job_ids=[job.id for job in jobs])
    return Page(
        items=[
            s.ProductionRollup(
                job_id=row.id,
                job_number=row.job_number,
                customer_name=row.customer_name,
                status=row.production_state,
                current_stage=", ".join(row.current_stages) or None,
                material_consumed=row.material_consumption[0].quantity
                if len(row.material_consumption) == 1
                else None,
                material_consumption=row.material_consumption,
                days_since_started=row.days_since_started,
            )
            for row in snapshot.all_jobs
        ],
        total=total,
        page=p.page,
        page_size=p.page_size,
        summary=counts,
    )


def quality_jobs(db: Session, p: ListParams) -> Page[s.QualityRow]:
    stmt = (
        select(JobTag, Job, Customer)
        .join(Job, Job.id == JobTag.job_id)
        .join(Customer, Customer.id == Job.customer_id)
        .where(~JobTag.is_deleted)
    )
    if p.q:
        stmt = stmt.where(
            or_(
                Job.job_number.ilike(f"%{p.q}%"),
                Customer.name.ilike(f"%{p.q}%"),
                JobTag.tag_number.ilike(f"%{p.q}%"),
            )
        )
    selected = stmt.with_only_columns(JobTag.id).subquery()
    raised = (
        select(QualityInspection.id).where(QualityInspection.job_tag_id == selected.c.id).exists()
    )
    pending = (
        select(QualityInspection.id)
        .where(QualityInspection.job_tag_id == selected.c.id, QualityInspection.result == "pending")
        .exists()
    )
    final_pass = (
        select(QualityInspection.id)
        .where(
            QualityInspection.job_tag_id == selected.c.id,
            QualityInspection.inspection_type == "final",
            QualityInspection.result == "passed",
        )
        .exists()
    )
    cleared = (
        select(FinalClearance.id)
        .where(FinalClearance.job_tag_id == selected.c.id, FinalClearance.cleared)
        .exists()
    )
    summary = db.execute(
        select(
            func.count().filter(~raised | pending).label("pending"),
            func.count().filter(raised).label("raised"),
            func.count().filter(raised & ~pending).label("completed"),
            func.count().filter(final_pass & ~cleared).label("awaiting"),
            func.count().filter(cleared).label("cleared"),
        ).select_from(selected)
    ).one()
    rows, total = page_rows(db, stmt.order_by(JobTag.created_at.desc(), JobTag.id), p)
    ids = [tag.id for tag, _, _ in rows]
    inspections = defaultdict(list)
    for row in db.scalars(
        select(QualityInspection)
        .where(QualityInspection.job_tag_id.in_(ids))
        .order_by(QualityInspection.call_raised_date.desc(), QualityInspection.id)
    ):
        inspections[row.job_tag_id].append(s.InspectionOut.model_validate(row))
    clearances = {
        row.job_tag_id: s.ClearanceOut.model_validate(row)
        for row in db.scalars(select(FinalClearance).where(FinalClearance.job_tag_id.in_(ids)))
    }
    return Page(
        items=[
            s.QualityRow(
                job=s.JobIdentity(
                    id=job.id, job_number=job.job_number, customer_name=customer.name
                ),
                tag=s.QualityTag(id=tag.id, tag_number=tag.tag_number),
                inspections=inspections[tag.id],
                clearance=clearances.get(tag.id),
            )
            for tag, job, customer in rows
        ],
        total=total,
        page=p.page,
        page_size=p.page_size,
        summary={str(key): int(value) for key, value in summary._mapping.items()},
    )
