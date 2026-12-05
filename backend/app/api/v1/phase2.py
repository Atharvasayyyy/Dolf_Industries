from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app.core.errors import AppError
from app.deps.auth import User
from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.models.entities import JobTag
from app.models.phase2 import (
    FinalClearance,
    Material,
    ProductionPlan,
    ProductionStageTemplate,
    ProductionTagStage,
    ProductionUpdate,
    PurchaseOrder,
    QualityInspection,
    StockTransaction,
    Supplier,
)
from app.repositories.admin import get
from app.schemas import phase2 as s
from app.schemas.admin import Page
from app.schemas.stock_filters import StockFilters
from app.services import lists
from app.services import phase2 as svc
from app.utils.pagination import Params

router = APIRouter(tags=["phase2"])


@router.get(
    "/suppliers",
    response_model=Page[s.SupplierOut],
    dependencies=[Depends(permit("procurement", "view"))],
)
def suppliers(db: DB, p: Params) -> Page[s.SupplierOut]:
    return lists.suppliers(db, p)


@router.post(
    "/suppliers",
    response_model=s.SupplierOut,
    status_code=201,
    dependencies=[Depends(permit("procurement", "create"))],
)
def supplier_create(data: s.SupplierIn, db: DB) -> Supplier:
    return svc.save_supplier(db, data)


@router.put(
    "/suppliers/{uid}",
    response_model=s.SupplierOut,
    dependencies=[Depends(permit("procurement", "edit"))],
)
def supplier_update(uid: UUID, data: s.SupplierIn, db: DB) -> Supplier:
    return svc.save_supplier(db, data, uid)


@router.get(
    "/materials",
    response_model=Page[s.MaterialOut],
    dependencies=[Depends(permit("stores", "view"))],
)
def materials(db: DB, p: Params) -> Page[s.MaterialOut]:
    return lists.materials(db, p)


@router.post(
    "/materials",
    response_model=s.MaterialOut,
    status_code=201,
    dependencies=[Depends(permit("stores", "create"))],
)
def material_create(data: s.MaterialIn, db: DB) -> Material:
    return svc.save_material(db, data)


@router.put(
    "/materials/{uid}",
    response_model=s.MaterialOut,
    dependencies=[Depends(permit("stores", "edit"))],
)
def material_update(uid: UUID, data: s.MaterialIn, db: DB) -> Material:
    return svc.save_material(db, data, uid)


@router.get(
    "/purchase-orders",
    response_model=Page[s.POOut],
    dependencies=[Depends(permit("procurement", "view"))],
)
def purchase_orders(db: DB, p: Params, expected_only: bool = False) -> Page[s.POOut]:
    return lists.purchase_orders(db, p, expected_only=expected_only)


@router.post(
    "/purchase-orders",
    response_model=s.POOut,
    status_code=201,
    dependencies=[Depends(permit("procurement", "create"))],
)
def purchase_order_create(data: s.POIn, db: DB) -> s.POOut:
    return svc.po_out(db, svc.save_po(db, data))


@router.put(
    "/purchase-orders/{uid}",
    response_model=s.POOut,
    dependencies=[Depends(permit("procurement", "edit"))],
)
def purchase_order_update(uid: UUID, data: s.POIn, db: DB) -> s.POOut:
    return svc.po_out(db, svc.save_po(db, data, uid))


@router.get(
    "/purchase-orders/{uid}",
    response_model=s.POOut,
    dependencies=[Depends(permit("procurement", "view"))],
)
def purchase_order_detail(uid: UUID, db: DB) -> s.POOut:
    return svc.po_out(db, get(db, PurchaseOrder, uid))


@router.post(
    "/stores/inward",
    response_model=s.StockOut,
    status_code=201,
    dependencies=[Depends(permit("stores", "create"))],
)
def store_inward(data: s.InwardIn, db: DB, user: User) -> StockTransaction:
    return svc.inward(db, data, user.profile.id)


@router.post(
    "/stores/outward",
    response_model=s.StockOut,
    status_code=201,
    dependencies=[Depends(permit("stores", "create"))],
)
def store_outward(data: s.OutwardIn, db: DB, user: User) -> StockTransaction:
    return svc.outward(db, data, user.profile.id)


@router.post(
    "/stores/adjustments",
    response_model=s.StockOut,
    status_code=201,
    dependencies=[Depends(permit("stores", "create"))],
)
def store_adjustment(data: s.AdjustmentIn, db: DB) -> StockTransaction:
    return svc.adjustment(db, data)


@router.get(
    "/stores/transactions",
    response_model=Page[s.StockOut],
    dependencies=[Depends(permit("stores", "view"))],
)
def transactions(db: DB, p: Params, filters: Annotated[StockFilters, Query()]) -> Page[s.StockOut]:
    return lists.transactions(
        db,
        p,
        filters.txn_type,
        filters.job_id,
        filters.material_id,
        filters.date_from,
        filters.date_to,
    )


@router.get(
    "/stores/stock",
    response_model=Page[s.BalanceOut],
    dependencies=[Depends(permit("stores", "view"))],
)
def stock(db: DB, p: Params) -> Page[s.BalanceOut]:
    return lists.stock(db, p)


@router.get(
    "/jobs/{job_id}/materials",
    response_model=Page[s.StockOut],
    dependencies=[Depends(permit("stores", "view"))],
)
def job_materials(job_id: UUID, db: DB, p: Params) -> Page[s.StockOut]:
    return lists.transactions(db, p, "outward", job_id)


@router.get(
    "/production/stages",
    response_model=Page[s.StageTemplateOut],
    dependencies=[Depends(permit("production", "view"))],
)
def stage_templates(db: DB, p: Params) -> Page[s.StageTemplateOut]:
    if p.sort == "created_at:desc":
        p.sort = "sequence:asc"
    return lists.record_page(
        db,
        select(ProductionStageTemplate).where(ProductionStageTemplate.name.ilike(f"%{p.q}%")),
        ProductionStageTemplate,
        p,
        s.StageTemplateOut,
        {"sequence", "name"},
    )


@router.post(
    "/production/stages",
    response_model=s.StageTemplateOut,
    status_code=201,
    dependencies=[Depends(permit("production", "create"))],
)
def stage_template_create(data: s.StageTemplateIn, db: DB) -> ProductionStageTemplate:
    row = ProductionStageTemplate(**data.model_dump())
    db.add(row)
    db.flush()
    return row


@router.put(
    "/production/stages/{uid}",
    response_model=s.StageTemplateOut,
    dependencies=[Depends(permit("production", "edit"))],
)
def stage_template_update(uid: UUID, data: s.StageTemplateIn, db: DB) -> ProductionStageTemplate:
    row = db.get(ProductionStageTemplate, uid)
    if not row:
        raise AppError(404, "NOT_FOUND", "Stage template not found")
    for k, v in data.model_dump().items():
        setattr(row, k, v)
    db.flush()
    return row


@router.get(
    "/production/jobs",
    response_model=Page[s.ProductionRollup],
    dependencies=[Depends(permit("production", "view"))],
)
def production_jobs(db: DB, user: User, p: Params, board: str | None = None) -> JSONResponse:
    payload = jsonable_encoder(lists.production_jobs(db, p, board))
    if "stores.view" not in user.permissions:
        for row in payload["items"]:
            row.pop("material_consumed", None)
    return JSONResponse(payload)


@router.get(
    "/production/jobs/{job_id}/tags",
    response_model=Page[s.TagIdentity],
    dependencies=[Depends(permit("production", "view"))],
)
def production_job_tags(job_id: UUID, db: DB, p: Params) -> Page[s.TagIdentity]:
    # Identity and equipment fields only: no commercial, invoice or stock data.
    return lists.record_page(
        db,
        select(JobTag).where(JobTag.job_id == job_id, ~JobTag.is_deleted),
        JobTag,
        p,
        s.TagIdentity,
    )


@router.get("/quality/jobs", dependencies=[Depends(permit("quality", "view"))])
def quality_jobs(db: DB, p: Params) -> Page[s.QualityRow]:
    return lists.quality_jobs(db, p)


@router.get(
    "/production/tags/{tag_id}/plan",
    response_model=s.PlanOut | None,
    dependencies=[Depends(permit("production", "view"))],
)
def plan_get(tag_id: UUID, db: DB) -> ProductionPlan | None:
    return db.scalar(select(ProductionPlan).where(ProductionPlan.job_tag_id == tag_id))


@router.put(
    "/production/tags/{tag_id}/plan",
    response_model=s.PlanOut,
    dependencies=[Depends(permit("production", "edit"))],
)
def plan_put(tag_id: UUID, data: s.PlanIn, db: DB) -> ProductionPlan:
    return svc.save_plan(db, tag_id, data)


@router.put(
    "/production/tags/{tag_id}/stages/{stage_id}",
    response_model=s.StageOut,
    dependencies=[Depends(permit("production", "edit"))],
)
def stage_put(tag_id: UUID, stage_id: UUID, data: s.StageUpdate, db: DB) -> ProductionTagStage:
    return svc.update_stage(db, tag_id, stage_id, data)


@router.post(
    "/production/tags/{tag_id}/updates",
    response_model=s.DailyUpdateOut,
    status_code=201,
    dependencies=[Depends(permit("production", "create"))],
)
def production_update(tag_id: UUID, data: s.DailyUpdateIn, db: DB) -> ProductionUpdate:
    return svc.daily_update(db, tag_id, data)


@router.get(
    "/production/tags/{tag_id}/updates",
    response_model=Page[s.DailyUpdateOut],
    dependencies=[Depends(permit("production", "view"))],
)
def production_history(
    tag_id: UUID, db: DB, p: Params, date_from: date | None = None, date_to: date | None = None
) -> Page[s.DailyUpdateOut]:
    # History defaults to event date, with the shared UUID tie breaker.
    if p.sort == "created_at:desc":
        p.sort = "update_date:desc"
    return svc.daily_updates(db, tag_id, p, date_from, date_to)


@router.get(
    "/production/tags/{tag_id}/stages",
    response_model=Page[s.StageOut],
    dependencies=[Depends(permit("production", "view"))],
)
def stages(tag_id: UUID, db: DB, p: Params) -> Page[s.StageOut]:
    return lists.record_page(
        db,
        select(ProductionTagStage).where(ProductionTagStage.job_tag_id == tag_id),
        ProductionTagStage,
        p,
        s.StageOut,
    )


@router.get(
    "/quality/tags/{tag_id}/inspections",
    response_model=Page[s.InspectionOut],
    dependencies=[Depends(permit("quality", "view"))],
)
def inspections(tag_id: UUID, db: DB, p: Params) -> Page[s.InspectionOut]:
    return lists.record_page(
        db,
        select(QualityInspection).where(QualityInspection.job_tag_id == tag_id),
        QualityInspection,
        p,
        s.InspectionOut,
    )


@router.post(
    "/quality/tags/{tag_id}/inspections",
    response_model=s.InspectionOut,
    status_code=201,
    dependencies=[Depends(permit("quality", "create"))],
)
def inspection_create(tag_id: UUID, data: s.InspectionIn, db: DB) -> QualityInspection:
    return svc.inspection(db, tag_id, data)


@router.put(
    "/quality/tags/{tag_id}/inspections/{uid}",
    response_model=s.InspectionOut,
    dependencies=[Depends(permit("quality", "edit"))],
)
def inspection_update(tag_id: UUID, uid: UUID, data: s.InspectionIn, db: DB) -> QualityInspection:
    return svc.inspection(db, tag_id, data, uid)


@router.post(
    "/quality/tags/{tag_id}/clearance",
    response_model=s.ClearanceOut,
    dependencies=[Depends(permit("quality", "approve"))],
)
def quality_clear(tag_id: UUID, db: DB, user: User) -> FinalClearance:
    return svc.clearance(db, tag_id, user.profile.id)


@router.get(
    "/quality/tags/{tag_id}/clearance",
    response_model=s.ClearanceOut | None,
    dependencies=[Depends(permit("quality", "view"))],
)
def quality_clearance_status(tag_id: UUID, db: DB) -> FinalClearance | None:
    return db.scalar(select(FinalClearance).where(FinalClearance.job_tag_id == tag_id))
