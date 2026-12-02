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
from app.utils.filtering import today_india

def _jobs(db:Session, q:str='', status:str|None=None):
    stmt=select(Job,Customer).join(Customer,Customer.id==Job.customer_id).where(Job.job_number.ilike(f'%{q}%') if q else True)
    if status:stmt=stmt.where(Job.status==status)
    return list(db.execute(stmt.order_by(Job.delivery_date.nulls_last(),Job.job_number)))
def account_jobs(db:Session,q:str='',customer_id=None,status=None,date_from=None,date_to=None):
    # Aggregate invoices before joining jobs: each non-deleted invoice is counted once,
    # independently of the number of equipment tags or any other job relationships.
    totals=(select(Invoice.job_id.label('job_id'),
                   func.sum(Invoice.amount).label('invoiced_total'),
                   func.count(Invoice.id).label('invoice_count'))
            .where(~Invoice.is_deleted).group_by(Invoice.job_id).subquery())
    stmt=(select(Job,Customer,func.coalesce(totals.c.invoiced_total,0),
                 func.coalesce(totals.c.invoice_count,0))
          .join(Customer,Customer.id==Job.customer_id)
          .outerjoin(totals,totals.c.job_id==Job.id))
    if q:
        stmt=stmt.where(Job.job_number.ilike(f'%{q}%')|Customer.name.ilike(f'%{q}%')|Job.po_number.ilike(f'%{q}%'))
    if customer_id:stmt=stmt.where(Job.customer_id==customer_id)
    if status:stmt=stmt.where(Job.status==status)
    if date_from:stmt=stmt.where(Job.delivery_date>=date_from)
    if date_to:stmt=stmt.where(Job.delivery_date<=date_to)
    rows=[]
    for job,customer,total,count in db.execute(stmt.order_by(Job.delivery_date.nulls_last(),Job.job_number)):
        total=Decimal(total)
        rows.append(s.AccountJob(id=job.id,job_number=job.job_number,customer_name=customer.name,
            po_number=job.po_number,po_value=job.po_value,payment_terms=job.payment_terms,
            invoiced_total=total,invoice_count=count,balance_not_invoiced=max(job.po_value-total,Decimal(0)),
            status=job.status,delivery_date=job.delivery_date))
    return rows
def account_invoices(db:Session,q:str='',customer_id=None,date_from=None,date_to=None):
    stmt=select(Invoice,Job,Customer).join(Job,Job.id==Invoice.job_id).join(Customer,Customer.id==Job.customer_id).where(~Invoice.is_deleted)
    if q:stmt=stmt.where(Invoice.invoice_number.ilike(f'%{q}%')|Job.job_number.ilike(f'%{q}%')|Customer.name.ilike(f'%{q}%'))
    if customer_id:stmt=stmt.where(Job.customer_id==customer_id)
    if date_from:stmt=stmt.where(Invoice.invoice_date>=date_from)
    if date_to:stmt=stmt.where(Invoice.invoice_date<=date_to)
    return [s.AccountInvoice(id=i.id,invoice_number=i.invoice_number,invoice_date=i.invoice_date,amount=i.amount,job_number=j.job_number,customer_name=c.name,job_id=j.id,notes=i.notes) for i,j,c in db.execute(stmt.order_by(Invoice.invoice_date.desc()))]
def management(db:Session, filters=None):
    from app.services.management import management_snapshot
    return management_snapshot(db, filters)

def production(db:Session, filters=None):
    snapshot=management(db, filters)
    progress=[{'job_id':row.id, 'job_number':row.job_number,
        'current_stage':', '.join(row.current_stages) or None,
        'material_consumed':row.material_consumption[0].quantity if len(row.material_consumption)==1 else None,
        'material_consumption':[item.model_dump() for item in row.material_consumption],
        'days_since_started':row.days_since_started, 'progress_percent':row.progress_percent}
        for row in snapshot.in_production.jobs]
    return s.ProductionDashboard(not_taken_up=snapshot.not_taken_up.jobs, in_progress=progress,
        completed=[row for row in snapshot.all_jobs if row.status=='completed'],
        last_month_completed_dispatched=snapshot.completed_last_month_dispatched.jobs,
        this_month_completed=snapshot.completed_this_month.jobs,
        stage_distribution=[{'stage':name, 'count':sum(name in row.current_stages for row in snapshot.in_production.jobs)}
            for name in sorted({name for row in snapshot.in_production.jobs for name in row.current_stages})])

def notifications(db:Session):
    today=today_india(); items=[]
    for job,customer in db.execute(select(Job,Customer).join(Customer,Customer.id==Job.customer_id).where(Job.status.not_in(['completed','cancelled']))):
        common={'job_number':job.job_number,'customer_name':customer.name,'delivery_date':job.delivery_date}
        if is_delayed(job):items.append(s.Notification(id=str(job.id)+'-delay',kind='delayed',title='Delayed job',message=f'{job.job_number} is delayed',href=f'/jobs/{job.id}',created_at=job.updated_at,**common))
        if job.delivery_date and 0<=(job.delivery_date-today).days<=7:items.append(s.Notification(id=str(job.id)+'-due',kind='due',title='Job due soon',message=f'{job.job_number} is due within 7 days',href=f'/jobs/{job.id}',created_at=job.updated_at,**common))
    for material_id,balance in db.execute(select(StockTransaction.material_id,func.sum(func.coalesce(StockTransaction.accepted_qty,0)-func.coalesce(StockTransaction.issued_qty,0)).label('b')).group_by(StockTransaction.material_id)):
        if balance<=0:items.append(s.Notification(id=str(material_id)+'-stock',kind='stock',title='Stock depleted',message='A material has reached zero stock',href='/stores',created_at=datetime.now(ZoneInfo('Asia/Kolkata'))))
    return sorted(items,key=lambda item:({'delayed':0,'due':1}.get(item.kind,2),item.delivery_date or date.max,item.job_number or '',item.id))
