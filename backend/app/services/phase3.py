# ruff: noqa
from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.models.entities import Customer, Invoice, Job, JobTag
from app.models.phase2 import ProductionPlan, ProductionStageTemplate, ProductionTagStage, QualityInspection, StockTransaction
from app.schemas import phase3 as s
from app.services.admin import is_delayed

def _jobs(db:Session, q:str='', status:str|None=None):
    stmt=select(Job,Customer).join(Customer,Customer.id==Job.customer_id).where(Job.job_number.ilike(f'%{q}%') if q else True)
    if status:stmt=stmt.where(Job.status==status)
    return list(db.execute(stmt.order_by(Job.delivery_date.nulls_last(),Job.job_number)))
def account_jobs(db:Session,q:str='',customer_id=None,status=None,date_from=None,date_to=None):
    rows=[]
    for job,customer in _jobs(db,q,status):
        if customer_id and job.customer_id!=customer_id:continue
        if date_from and (not job.delivery_date or job.delivery_date<date_from):continue
        if date_to and (not job.delivery_date or job.delivery_date>date_to):continue
        total=db.scalar(select(func.coalesce(func.sum(Invoice.amount),0)).where(Invoice.job_id==job.id,~Invoice.is_deleted)) or Decimal(0)
        count=db.scalar(select(func.count()).select_from(Invoice).where(Invoice.job_id==job.id,~Invoice.is_deleted)) or 0
        rows.append(s.AccountJob(id=job.id,job_number=job.job_number,customer_name=customer.name,po_number=job.po_number,po_value=job.po_value,payment_terms=job.payment_terms,invoiced_total=total,invoice_count=count,balance_not_invoiced=max(job.po_value-total,Decimal(0)),status=job.status,delivery_date=job.delivery_date))
    return rows
def account_invoices(db:Session,q:str='',customer_id=None,date_from=None,date_to=None):
    stmt=select(Invoice,Job,Customer).join(Job,Job.id==Invoice.job_id).join(Customer,Customer.id==Job.customer_id).where(~Invoice.is_deleted)
    if q:stmt=stmt.where(Invoice.invoice_number.ilike(f'%{q}%')|Job.job_number.ilike(f'%{q}%')|Customer.name.ilike(f'%{q}%'))
    if customer_id:stmt=stmt.where(Job.customer_id==customer_id)
    if date_from:stmt=stmt.where(Invoice.invoice_date>=date_from)
    if date_to:stmt=stmt.where(Invoice.invoice_date<=date_to)
    return [s.AccountInvoice(id=i.id,invoice_number=i.invoice_number,invoice_date=i.invoice_date,amount=i.amount,job_number=j.job_number,customer_name=c.name,job_id=j.id) for i,j,c in db.execute(stmt.order_by(Invoice.invoice_date.desc()))]
def section(rows):return s.ManagementSection(count=len(rows),value=sum((x.po_value for x in rows),Decimal(0)),jobs=rows)
def management(db:Session):
    all_jobs=account_jobs(db); today=datetime.now(ZoneInfo('Asia/Kolkata')).date(); first=date(today.year,today.month,1); next_month=(first.replace(day=28)+timedelta(days=4)).replace(day=1); after=(next_month.replace(day=28)+timedelta(days=4)).replace(day=1)
    active=[x for x in all_jobs if x.status not in ('completed','cancelled')]; due1=[x for x in active if x.delivery_date and first<=x.delivery_date<next_month]; due2=[x for x in active if x.delivery_date and next_month<=x.delivery_date<after]; due3=[x for x in active if x.delivery_date and x.delivery_date>=after]
    plans={p.job_tag_id:p.status for p in db.scalars(select(ProductionPlan))}; not_taken=[]; planned=[]; in_prod=[]
    for row in all_jobs:
        tags=list(db.scalars(select(JobTag.id).where(JobTag.job_id==row.id,~JobTag.is_deleted))); statuses=[plans.get(t,'not_taken_up') for t in tags]
        (in_prod if 'in_production' in statuses else planned if 'planned' in statuses else not_taken).append(row)
    month=[{'month':str(m),'count':sum(1 for x in active if x.delivery_date and x.delivery_date.month==m),'value':sum((x.po_value for x in active if x.delivery_date and x.delivery_date.month==m),Decimal(0))} for m in range(1,13)]
    return s.ManagementDashboard(total_orders=len(all_jobs),completed=sum(x.status=='completed' for x in all_jobs),cancelled=sum(x.status=='cancelled' for x in all_jobs),orders_on_hand=section(active),due_this_month=section(due1),due_next_month=section(due2),due_after_next_month=section(due3),not_taken_up=section(not_taken),planned=section(planned),in_production=section(in_prod),active=sum(x.status=='active' for x in all_jobs),hold=sum(x.status=='hold' for x in all_jobs),delayed=sum(is_delayed(db.get(Job,x.id)) for x in all_jobs),due_by_month=month,production_status=[{'status':'not_taken_up','count':len(not_taken)},{'status':'planned','count':len(planned)},{'status':'in_production','count':len(in_prod)}],order_value_trend=month)
def production(db:Session):
    m=management(db); all_jobs=account_jobs(db); completed=[x for x in all_jobs if x.status=='completed']; today=datetime.now(ZoneInfo('Asia/Kolkata')).date(); first=date(today.year,today.month,1); prev=(first-timedelta(days=1)).replace(day=1)
    progress=[]
    for row in m.in_production.jobs:
        tags=list(db.scalars(select(JobTag.id).where(JobTag.job_id==row.id,~JobTag.is_deleted))); stage=db.scalar(select(ProductionStageTemplate.name).join(ProductionTagStage,ProductionTagStage.stage_template_id==ProductionStageTemplate.id).where(ProductionTagStage.job_tag_id.in_(tags),ProductionTagStage.status=='in_progress').limit(1)) if tags else None; plan=db.scalar(select(ProductionPlan).where(ProductionPlan.job_tag_id.in_(tags)).order_by(ProductionPlan.actual_start_date).limit(1)) if tags else None; consumed=db.scalar(select(func.coalesce(func.sum(StockTransaction.issued_qty),0)).where(StockTransaction.job_id==row.id,StockTransaction.txn_type=='outward')) or Decimal(0); days=(today-plan.actual_start_date).days if plan and plan.actual_start_date else None; progress.append({'job_id':row.id,'job_number':row.job_number,'current_stage':stage,'material_consumed':consumed,'days_since_started':days})
    return s.ProductionDashboard(not_taken_up=m.not_taken_up.jobs,in_progress=progress,completed=completed,last_month_completed_dispatched=[x for x in completed if x.delivery_date and prev<=x.delivery_date<first],this_month_completed=[x for x in completed if x.delivery_date and x.delivery_date>=first],stage_distribution=[])
def notifications(db:Session):
    today=datetime.now(ZoneInfo('Asia/Kolkata')).date(); items=[]
    for job,customer in db.execute(select(Job,Customer).join(Customer,Customer.id==Job.customer_id).where(Job.status.not_in(['completed','cancelled']))):
        common={'job_number':job.job_number,'customer_name':customer.name,'delivery_date':job.delivery_date}
        if is_delayed(job):items.append(s.Notification(id=str(job.id)+'-delay',kind='delayed',title='Delayed job',message=f'{job.job_number} is delayed',href=f'/jobs/{job.id}',created_at=job.updated_at,**common))
        if job.delivery_date and 0<=(job.delivery_date-today).days<=7:items.append(s.Notification(id=str(job.id)+'-due',kind='due',title='Job due soon',message=f'{job.job_number} is due within 7 days',href=f'/jobs/{job.id}',created_at=job.updated_at,**common))
    for material_id,balance in db.execute(select(StockTransaction.material_id,func.sum(func.coalesce(StockTransaction.accepted_qty,0)-func.coalesce(StockTransaction.issued_qty,0)).label('b')).group_by(StockTransaction.material_id)):
        if balance<=0:items.append(s.Notification(id=str(material_id)+'-stock',kind='stock',title='Stock depleted',message='A material has reached zero stock',href='/stores',created_at=datetime.now(ZoneInfo('Asia/Kolkata'))))
    return items
