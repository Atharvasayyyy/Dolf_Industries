# ruff: noqa
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session
from app.core.errors import AppError
from app.models.entities import Job, JobTag
from app.models.phase2 import *
from app.schemas import phase2 as s
from app.services.admin import audit
from app.repositories import phase2 as repo
from app.repositories.admin import get
from app.schemas.admin import Page
from app.utils.pagination import ListParams
from app.repositories.stock import balance as stock_balance
from app.services.job_rules import writable_job, writable_tag

def daily_updates(db:Session,tag_id:UUID,p:ListParams,date_from:date|None,date_to:date|None):
    get(db,JobTag,tag_id)
    if date_from and date_to and date_from > date_to:
        raise AppError(422,'INVALID_DATE_RANGE','Start date must be before end date')
    rows,total=repo.daily_updates(db,tag_id,p,date_from,date_to)
    return Page[s.DailyUpdateOut](items=[s.DailyUpdateOut.model_validate(row) for row in rows],
                                  total=total,page=p.page,page_size=p.page_size)

def list_rows(db:Session, model:type, q:str=''):
    stmt=select(model)
    if q and hasattr(model,'name'): stmt=stmt.where(model.name.ilike(f'%{q}%'))
    return list(db.scalars(stmt.order_by(model.created_at.desc())))
def save_supplier(db:Session,data:s.SupplierIn,uid:UUID|None=None):
    row=db.get(Supplier,uid) if uid else Supplier();
    for k,v in data.model_dump().items(): setattr(row,k,v)
    db.add(row);db.flush();return row
def save_material(db:Session,data:s.MaterialIn,uid:UUID|None=None):
    row=db.get(Material,uid) if uid else Material();
    for k,v in data.model_dump().items(): setattr(row,k,v)
    db.add(row);db.flush();return row
def save_po(db:Session,data:s.POIn,uid:UUID|None=None):
    row=db.scalar(select(PurchaseOrder).where(PurchaseOrder.id==uid).with_for_update()) if uid else PurchaseOrder(status='open');
    if row is None: raise AppError(404,'NOT_FOUND','Purchase order not found')
    for job_id in sorted({x for x in (row.job_id,data.job_id) if x is not None}):
        writable_job(db,job_id,'procurement')
    duplicate = db.scalar(select(PurchaseOrder.id).where(func.lower(PurchaseOrder.po_number) == data.po_number.lower(), PurchaseOrder.id != (uid or UUID(int=0))))
    if duplicate: raise AppError(409,'DUPLICATE_PO_NUMBER','A purchase order with this reference already exists')
    before = {k: getattr(row, k) for k in ('po_number','po_date','supplier_id','job_id','delivery_date','status')} if uid else None
    for k,v in data.model_dump(exclude={'items'}).items(): setattr(row,k,v)
    db.add(row);db.flush()
    if uid: db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id==uid).delete(synchronize_session=False)
    for item in data.items: db.add(PurchaseOrderItem(purchase_order_id=row.id,**item.model_dump()))
    db.flush()
    derive_po_status(db,row.id)
    if uid: audit(db, 'purchase_orders', row.id, 'PURCHASE_ORDER_UPDATED', None, before, {'po_number': row.po_number, 'status': row.status})
    return row
def po_out(db:Session,row:PurchaseOrder):
    supplier = db.get(Supplier, row.supplier_id)
    job = db.get(Job, row.job_id) if row.job_id else None
    items=[]; total=Decimal(0)
    received_by_material=dict(db.execute(select(StockTransaction.material_id,func.sum(StockTransaction.accepted_qty)).where(StockTransaction.purchase_order_id==row.id,StockTransaction.txn_type=='inward').group_by(StockTransaction.material_id)).all())
    remaining=dict(received_by_material)
    ordered_total=Decimal(0)
    received_total=Decimal(0)
    for item in db.scalars(select(PurchaseOrderItem).where(PurchaseOrderItem.purchase_order_id==row.id).order_by(PurchaseOrderItem.created_at,PurchaseOrderItem.id)):
        ordered = item.quantity * item.item_rate; total += ordered
        ordered_total += item.quantity
        received = min(item.quantity,remaining.get(item.material_id,Decimal(0)))
        remaining[item.material_id]=remaining.get(item.material_id,Decimal(0))-received
        received_total += received
        items.append(s.POItemOut.model_validate({k: getattr(item, k) for k in ('id','purchase_order_id','material_id','item_description','quantity','item_rate','created_at','updated_at')} | {'received_qty': received, 'pending_qty': max(item.quantity-received, Decimal(0)), 'total_amount': ordered}))
    return s.POOut(**{k:getattr(row,k) for k in ('id','po_number','po_date','supplier_id','job_id','delivery_date','delivery_terms','payment_terms','insurance_scope','test_certificate_required','status','notes','created_at','updated_at')}, supplier_name=supplier.name if supplier else None, job_number=job.job_number if job else None, total_amount=total, received_quantity=received_total, pending_quantity=max(ordered_total-received_total,Decimal(0)), items=items)
def _job_ok(db:Session,job_id:UUID):
    return writable_job(db,job_id,'stock_issue')
def inward(db:Session,data:s.InwardIn,actor:UUID|None=None):
    if data.rejected_qty != data.received_qty-data.accepted_qty: raise AppError(422,'QUANTITY_MISMATCH','Rejected quantity must equal received minus accepted')
    if data.rejected_qty>0 and not data.rejection_reason: raise AppError(422,'REJECTION_REASON_REQUIRED','Rejection reason is required')
    if data.purchase_order_id:
        # All receipt paths lock PO before material; the material lock also serializes issues.
        po = db.scalar(select(PurchaseOrder).where(PurchaseOrder.id==data.purchase_order_id).with_for_update())
        if not po: raise AppError(404, 'NOT_FOUND', 'Purchase order not found')
    for job_id in sorted({x for x in (data.job_id,po.job_id if data.purchase_order_id else None) if x is not None}):
        writable_job(db,job_id,'receipt')
    get(db,Material,data.material_id,lock=True)
    if data.purchase_order_id:
        ordered = db.scalar(select(func.coalesce(func.sum(PurchaseOrderItem.quantity),0)).where(PurchaseOrderItem.purchase_order_id==po.id, PurchaseOrderItem.material_id==data.material_id)) or Decimal(0)
        received = db.scalar(select(func.coalesce(func.sum(StockTransaction.accepted_qty),0)).where(StockTransaction.purchase_order_id==po.id, StockTransaction.material_id==data.material_id, StockTransaction.txn_type=='inward')) or Decimal(0)
        if ordered <= 0:
            raise AppError(409,'MATERIAL_NOT_ORDERED','Material must have a positive ordered quantity on this purchase order')
        if received + data.accepted_qty > ordered:
            raise AppError(409, 'RECEIPT_EXCEEDS_ORDERED', 'Accepted quantity exceeds the ordered quantity; review the discrepancy before receiving it')
    row=StockTransaction(txn_type='inward',**data.model_dump());db.add(row);db.flush()
    if data.purchase_order_id: derive_po_status(db,data.purchase_order_id)
    return row
def available(db:Session,material_id:UUID,job_id:UUID|None=None):
    material = db.scalar(select(Material).where(Material.id == material_id).with_for_update())
    if material is None:
        raise AppError(404, 'NOT_FOUND', 'Material not found')
    return stock_balance(db,material_id)
def outward(db:Session,data:s.OutwardIn,actor:UUID|None=None):
    _job_ok(db,data.job_id); balance=available(db,data.material_id,data.job_id)
    if balance<data.issued_qty: raise AppError(409,'INSUFFICIENT_STOCK',f'Available stock is {balance}')
    row=StockTransaction(txn_type='outward',**data.model_dump());db.add(row);db.flush();return row
def adjustment(db:Session,data:s.AdjustmentIn):
    balance=available(db,data.material_id)
    if balance+data.adjustment_qty<0:
        raise AppError(409,'INSUFFICIENT_STOCK',f'Available stock is {balance}')
    row=StockTransaction(txn_type='adjustment',**data.model_dump());db.add(row);db.flush();return row
def derive_po_status(db:Session,po_id:UUID):
    po=db.get(PurchaseOrder,po_id)
    if not po:return
    ordered=dict(db.execute(select(PurchaseOrderItem.material_id,func.sum(PurchaseOrderItem.quantity)).where(PurchaseOrderItem.purchase_order_id==po_id).group_by(PurchaseOrderItem.material_id)).all())
    received=dict(db.execute(select(StockTransaction.material_id,func.sum(StockTransaction.accepted_qty)).where(StockTransaction.purchase_order_id==po_id,StockTransaction.txn_type=='inward').group_by(StockTransaction.material_id)).all())
    closed=bool(ordered) and all(material is not None and qty>0 and received.get(material,0)>=qty for material,qty in ordered.items())
    po.status='closed' if closed else 'partially_received' if any(qty>0 for qty in received.values()) else 'open';db.flush()
def save_plan(db:Session,tag_id:UUID,data:s.PlanIn):
    writable_tag(db,tag_id,'production')
    row=db.scalar(select(ProductionPlan).where(ProductionPlan.job_tag_id==tag_id)) or ProductionPlan(job_tag_id=tag_id)
    vals=data.model_dump(exclude={'stage_days'}); 
    if vals.get('planned_start_date') and vals.get('manufacturing_days') and not vals.get('expected_completion_date'): vals['expected_completion_date']=vals['planned_start_date']+timedelta(days=float(vals['manufacturing_days']))
    for k,v in vals.items(): setattr(row,k,v)
    db.add(row);db.flush()
    templates=list(db.scalars(select(ProductionStageTemplate).where(ProductionStageTemplate.is_active).order_by(ProductionStageTemplate.sequence)))
    for t in templates:
        stage=db.scalar(select(ProductionTagStage).where(ProductionTagStage.job_tag_id==tag_id,ProductionTagStage.stage_template_id==t.id))
        if not stage: db.add(ProductionTagStage(job_tag_id=tag_id,stage_template_id=t.id,planned_days=data.stage_days.get(t.id,Decimal(1)),status='pending'))
        elif t.id in data.stage_days: stage.planned_days=data.stage_days[t.id]
    db.flush();return row
def update_stage(db:Session,tag_id:UUID,stage_id:UUID,data:s.StageUpdate):
    writable_tag(db,tag_id,'production')
    row=db.scalar(select(ProductionTagStage).where(ProductionTagStage.job_tag_id==tag_id,ProductionTagStage.stage_template_id==stage_id))
    if not row: raise AppError(404,'NOT_FOUND','Stage not found')
    if data.planned_days is not None:row.planned_days=data.planned_days
    row.status=data.status;row.completed_at=datetime.now(timezone.utc) if data.status=='done' else None;db.flush();return row
def daily_update(db:Session,tag_id:UUID,data:s.DailyUpdateIn):
    writable_tag(db,tag_id,'production')
    if data.current_status=='delayed' and not data.delay_reason:raise AppError(422,'DELAY_REASON_REQUIRED','Delay reason is required')
    row=ProductionUpdate(job_tag_id=tag_id,**data.model_dump());db.add(row)
    plan=db.scalar(select(ProductionPlan).where(ProductionPlan.job_tag_id==tag_id))
    if plan and data.current_status in ('in_production','started') and not plan.actual_start_date:plan.actual_start_date=data.update_date;plan.status='in_production'
    db.flush();return row
def production_rollups(db:Session):
    jobs=list(db.scalars(select(Job).order_by(Job.created_at.desc())))
    result=[]
    for job in jobs:
        tags=list(db.scalars(select(JobTag).where(JobTag.job_id==job.id,~JobTag.is_deleted)))
        plans=[db.scalar(select(ProductionPlan).where(ProductionPlan.job_tag_id==t.id)) for t in tags]
        statuses=[p.status for p in plans if p]
        status='in_production' if 'in_production' in statuses else 'planned' if 'planned' in statuses else 'completed' if statuses and all(x=='completed' for x in statuses) else 'not_taken_up'
        stage=db.scalar(select(ProductionStageTemplate.name).join(ProductionTagStage,ProductionTagStage.stage_template_id==ProductionStageTemplate.id).where(ProductionTagStage.job_tag_id.in_([t.id for t in tags]),ProductionTagStage.status=='in_progress').limit(1)) if tags else None
        consumed=db.scalar(select(func.coalesce(func.sum(StockTransaction.issued_qty),0)).where(StockTransaction.job_id==job.id,StockTransaction.txn_type=='outward')) or Decimal(0)
        started=[p.actual_start_date for p in plans if p and p.actual_start_date]
        result.append(s.ProductionRollup(job_id=job.id,status=status,current_stage=stage,material_consumed=consumed,days_since_started=(date.today()-min(started)).days if started else None))
    return result
def inspection(db:Session,tag_id:UUID,data:s.InspectionIn,uid:UUID|None=None):
    writable_tag(db,tag_id,'quality')
    row=get(db,QualityInspection,uid) if uid else QualityInspection(job_tag_id=tag_id)
    if row.job_tag_id!=tag_id:raise AppError(404,'NOT_FOUND','Inspection not found in this tag')
    for k,v in data.model_dump().items():setattr(row,k,v)
    db.add(row);db.flush();return row
def clearance(db:Session,tag_id:UUID,actor:UUID):
    writable_tag(db,tag_id,'quality')
    if not db.scalar(select(QualityInspection.id).where(QualityInspection.job_tag_id==tag_id,QualityInspection.inspection_type=='final',QualityInspection.result=='passed')):raise AppError(409,'FINAL_INSPECTION_REQUIRED','A passed final inspection is required')
    row=db.scalar(select(FinalClearance).where(FinalClearance.job_tag_id==tag_id)) or FinalClearance(job_tag_id=tag_id)
    row.cleared=True;row.cleared_by=actor;row.cleared_at=datetime.now(timezone.utc);db.add(row);db.flush();return row
