# ruff: noqa
from datetime import date
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends
from app.deps.auth import User
from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.models.phase2 import *
from app.models.entities import JobTag, Job, Customer
from sqlalchemy import select
from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder
from app.schemas import phase2 as s
from app.services import phase2 as svc
from app.utils.pagination import Params
from app.schemas.admin import Page

router=APIRouter(tags=['phase2'])
@router.get('/suppliers',response_model=list[s.SupplierOut],dependencies=[Depends(permit('procurement','view'))])
def suppliers(db:DB,p:Params):return [s.SupplierOut.model_validate(x) for x in svc.list_rows(db,Supplier,p.q)]
@router.post('/suppliers',response_model=s.SupplierOut,status_code=201,dependencies=[Depends(permit('procurement','create'))])
def supplier_create(data:s.SupplierIn,db:DB):return svc.save_supplier(db,data)
@router.put('/suppliers/{uid}',response_model=s.SupplierOut,dependencies=[Depends(permit('procurement','edit'))])
def supplier_update(uid:UUID,data:s.SupplierIn,db:DB):return svc.save_supplier(db,data,uid)
@router.get('/materials',response_model=list[s.MaterialOut],dependencies=[Depends(permit('stores','view'))])
def materials(db:DB,p:Params):return [s.MaterialOut.model_validate(x) for x in svc.list_rows(db,Material,p.q)]
@router.post('/materials',response_model=s.MaterialOut,status_code=201,dependencies=[Depends(permit('stores','create'))])
def material_create(data:s.MaterialIn,db:DB):return svc.save_material(db,data)
@router.put('/materials/{uid}',response_model=s.MaterialOut,dependencies=[Depends(permit('stores','edit'))])
def material_update(uid:UUID,data:s.MaterialIn,db:DB):return svc.save_material(db,data,uid)
@router.get('/purchase-orders',response_model=list[s.POOut],dependencies=[Depends(permit('procurement','view'))])
def purchase_orders(db:DB,p:Params):return [svc.po_out(db,x) for x in svc.list_rows(db,PurchaseOrder,p.q)]
@router.post('/purchase-orders',response_model=s.POOut,status_code=201,dependencies=[Depends(permit('procurement','create'))])
def purchase_order_create(data:s.POIn,db:DB):return svc.po_out(db,svc.save_po(db,data))
@router.put('/purchase-orders/{uid}',response_model=s.POOut,dependencies=[Depends(permit('procurement','edit'))])
def purchase_order_update(uid:UUID,data:s.POIn,db:DB):return svc.po_out(db,svc.save_po(db,data,uid))
@router.get('/purchase-orders/{uid}',response_model=s.POOut,dependencies=[Depends(permit('procurement','view'))])
def purchase_order_detail(uid:UUID,db:DB):return svc.po_out(db,db.get(PurchaseOrder,uid))
@router.post('/stores/inward',response_model=s.StockOut,status_code=201,dependencies=[Depends(permit('stores','create'))])
def store_inward(data:s.InwardIn,db:DB,user:User):return svc.inward(db,data,user.profile.id)
@router.post('/stores/outward',response_model=s.StockOut,status_code=201,dependencies=[Depends(permit('stores','create'))])
def store_outward(data:s.OutwardIn,db:DB,user:User):return svc.outward(db,data,user.profile.id)
@router.post('/stores/adjustments',response_model=s.StockOut,status_code=201,dependencies=[Depends(permit('stores','create'))])
def store_adjustment(data:s.AdjustmentIn,db:DB):return svc.adjustment(db,data)
@router.get('/stores/transactions',response_model=list[s.StockOut],dependencies=[Depends(permit('stores','view'))])
def transactions(db:DB,p:Params,txn_type:str|None=None,job_id:UUID|None=None,material_id:UUID|None=None):
    from sqlalchemy import select
    q=select(StockTransaction)
    if txn_type:q=q.where(StockTransaction.txn_type==txn_type)
    if job_id:q=q.where(StockTransaction.job_id==job_id)
    if material_id:q=q.where(StockTransaction.material_id==material_id)
    return list(db.scalars(q.order_by(StockTransaction.txn_date.desc()).offset((p.page-1)*p.page_size).limit(p.page_size)))
@router.get('/stores/stock',response_model=list[s.BalanceOut],dependencies=[Depends(permit('stores','view'))])
def stock(db:DB):
    from sqlalchemy import text
    return list(db.execute(text('SELECT material_id, NULLIF(job_id,\'00000000-0000-0000-0000-000000000000\') AS job_id, balance FROM v_stock_balance WHERE balance <> 0')).mappings())
@router.get('/jobs/{job_id}/materials',response_model=list[s.StockOut],dependencies=[Depends(permit('stores','view'))])
def job_materials(job_id:UUID,db:DB):return list(db.scalars(__import__('sqlalchemy').select(StockTransaction).where(StockTransaction.job_id==job_id,StockTransaction.txn_type=='outward').order_by(StockTransaction.txn_date.desc())))
@router.get('/production/stages',response_model=list[s.StageTemplateOut],dependencies=[Depends(permit('production','view'))])
def stage_templates(db:DB):return list(db.scalars(__import__('sqlalchemy').select(ProductionStageTemplate).order_by(ProductionStageTemplate.sequence)))
@router.post('/production/stages',response_model=s.StageTemplateOut,status_code=201,dependencies=[Depends(permit('production','create'))])
def stage_template_create(data:s.StageTemplateIn,db:DB):
    row=ProductionStageTemplate(**data.model_dump());db.add(row);db.flush();return row
@router.put('/production/stages/{uid}',response_model=s.StageTemplateOut,dependencies=[Depends(permit('production','edit'))])
def stage_template_update(uid:UUID,data:s.StageTemplateIn,db:DB):
    row=db.get(ProductionStageTemplate,uid)
    if not row: raise __import__('app.core.errors',fromlist=['AppError']).AppError(404,'NOT_FOUND','Stage template not found')
    for k,v in data.model_dump().items():setattr(row,k,v)
    db.flush();return row
@router.get('/production/jobs',response_model=list[s.ProductionRollup],dependencies=[Depends(permit('production','view'))])
def production_jobs(db:DB,user:User):
    rows=jsonable_encoder(svc.production_rollups(db))
    identities={str(job.id):(job,customer) for job,customer in db.execute(select(Job,Customer).join(Customer,Job.customer_id==Customer.id))}
    for row in rows:
        job,customer=identities[row['job_id']]
        row.update(job_number=job.job_number,customer_name=customer.name)
        if 'stores.view' not in user.permissions:row.pop('material_consumed',None)
    return JSONResponse(rows)

@router.get('/production/jobs/{job_id}/tags',dependencies=[Depends(permit('production','view'))])
def production_job_tags(job_id:UUID,db:DB):
    # Identity and equipment fields only: no commercial, invoice or stock data.
    return {'tags':[{'id':tag.id,'tag_number':tag.tag_number,'item_description':tag.item_description,'quantity':tag.quantity} for tag in db.scalars(select(JobTag).where(JobTag.job_id==job_id,~JobTag.is_deleted))]}

@router.get('/quality/jobs',dependencies=[Depends(permit('quality','view'))])
def quality_jobs(db:DB):
    inspections={}
    for row in db.scalars(select(QualityInspection).order_by(QualityInspection.call_raised_date.desc())):
        inspections.setdefault(row.job_tag_id,[]).append(s.InspectionOut.model_validate(row))
    clearances={row.job_tag_id:s.ClearanceOut.model_validate(row) for row in db.scalars(select(FinalClearance))}
    return [{'job':{'id':job.id,'job_number':job.job_number,'customer_name':customer.name},'tag':{'id':tag.id,'tag_number':tag.tag_number},'inspections':inspections.get(tag.id,[]),'clearance':clearances.get(tag.id)} for tag,job,customer in db.execute(select(JobTag,Job,Customer).join(Job,JobTag.job_id==Job.id).join(Customer,Job.customer_id==Customer.id).where(~JobTag.is_deleted))]
@router.get('/production/tags/{tag_id}/plan',response_model=s.PlanOut|None,dependencies=[Depends(permit('production','view'))])
def plan_get(tag_id:UUID,db:DB):return db.scalar(__import__('sqlalchemy').select(ProductionPlan).where(ProductionPlan.job_tag_id==tag_id))
@router.put('/production/tags/{tag_id}/plan',response_model=s.PlanOut,dependencies=[Depends(permit('production','edit'))])
def plan_put(tag_id:UUID,data:s.PlanIn,db:DB):return svc.save_plan(db,tag_id,data)
@router.put('/production/tags/{tag_id}/stages/{stage_id}',response_model=s.StageOut,dependencies=[Depends(permit('production','edit'))])
def stage_put(tag_id:UUID,stage_id:UUID,data:s.StageUpdate,db:DB):return svc.update_stage(db,tag_id,stage_id,data)
@router.post('/production/tags/{tag_id}/updates',response_model=s.DailyUpdateOut,status_code=201,dependencies=[Depends(permit('production','create'))])
def production_update(tag_id:UUID,data:s.DailyUpdateIn,db:DB):return svc.daily_update(db,tag_id,data)
@router.get('/production/tags/{tag_id}/updates',response_model=Page[s.DailyUpdateOut],dependencies=[Depends(permit('production','view'))])
def production_history(tag_id:UUID,db:DB,p:Params,date_from:date|None=None,date_to:date|None=None):
    # History defaults to event date, with the shared UUID tie breaker.
    if p.sort=='created_at:desc':p.sort='update_date:desc'
    return svc.daily_updates(db,tag_id,p,date_from,date_to)
@router.get('/production/tags/{tag_id}/stages',response_model=list[s.StageOut],dependencies=[Depends(permit('production','view'))])
def stages(tag_id:UUID,db:DB):return list(db.scalars(__import__('sqlalchemy').select(ProductionTagStage).where(ProductionTagStage.job_tag_id==tag_id).order_by(ProductionTagStage.created_at)))
@router.get('/quality/tags/{tag_id}/inspections',response_model=list[s.InspectionOut],dependencies=[Depends(permit('quality','view'))])
def inspections(tag_id:UUID,db:DB):return list(db.scalars(__import__('sqlalchemy').select(QualityInspection).where(QualityInspection.job_tag_id==tag_id).order_by(QualityInspection.call_raised_date.desc())))
@router.post('/quality/tags/{tag_id}/inspections',response_model=s.InspectionOut,status_code=201,dependencies=[Depends(permit('quality','create'))])
def inspection_create(tag_id:UUID,data:s.InspectionIn,db:DB):return svc.inspection(db,tag_id,data)
@router.put('/quality/tags/{tag_id}/inspections/{uid}',response_model=s.InspectionOut,dependencies=[Depends(permit('quality','edit'))])
def inspection_update(tag_id:UUID,uid:UUID,data:s.InspectionIn,db:DB):return svc.inspection(db,tag_id,data,uid)
@router.post('/quality/tags/{tag_id}/clearance',response_model=s.ClearanceOut,dependencies=[Depends(permit('quality','approve'))])
def quality_clear(tag_id:UUID,db:DB,user:User):return svc.clearance(db,tag_id,user.profile.id)
@router.get('/quality/tags/{tag_id}/clearance',response_model=s.ClearanceOut|None,dependencies=[Depends(permit('quality','view'))])
def quality_clearance_status(tag_id:UUID,db:DB):return db.scalar(__import__('sqlalchemy').select(FinalClearance).where(FinalClearance.job_tag_id==tag_id))
