# ruff: noqa
from datetime import date
from typing import Annotated
from fastapi import APIRouter, Depends, Query
from app.deps.auth import User
from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.schemas import phase3 as s
from app.services import phase3 as svc
from app.services.admin import audit
from app.services.management import DashboardFilters
from app.services.export_files import ExportFormat, export_file
from app.services.payload_access import forbidden_fields, readable_payload
from starlette.responses import JSONResponse

router=APIRouter(tags=['phase3'])
@router.get('/accounts/jobs',response_model=list[s.AccountJob],dependencies=[Depends(permit('accounts','view'))])
def accounts_jobs(db:DB,q:str='',customer_id=None,status=None,date_from:date|None=None,date_to:date|None=None):return svc.account_jobs(db,q,customer_id,status,date_from,date_to)
@router.get('/accounts/invoices',response_model=list[s.AccountInvoice],dependencies=[Depends(permit('accounts','view'))])
def accounts_invoices(db:DB,q:str='',customer_id=None,date_from:date|None=None,date_to:date|None=None):return svc.account_invoices(db,q,customer_id,date_from,date_to)
@router.get('/accounts/summary',response_model=s.AccountsSummary,dependencies=[Depends(permit('accounts','view'))])
def accounts_summary(db:DB):
    rows=svc.account_jobs(db);return s.AccountsSummary(total_po_value=sum((x.po_value for x in rows),0),total_invoiced=sum((x.invoiced_total for x in rows),0),total_not_invoiced=sum((x.balance_not_invoiced for x in rows),0))
@router.get('/dashboards/management',response_model=s.ManagementDashboard,dependencies=[Depends(permit('dashboard','view'))])
def management(db:DB, user:User, filters:Annotated[DashboardFilters, Query()]):return JSONResponse(readable_payload(svc.management(db, filters),user))
@router.get('/dashboards/production',response_model=s.ProductionDashboard,dependencies=[Depends(permit('dashboard','view'))])
def production(db:DB, user:User, filters:Annotated[DashboardFilters, Query()]):return JSONResponse(readable_payload(svc.production(db, filters),user))
@router.get('/notifications',response_model=list[s.Notification],dependencies=[Depends(permit('dashboard','view'))])
def notifications(db:DB,user:User):return [item for item in svc.notifications(db) if (item.kind=='stock' and 'stores.view' in user.permissions) or (item.kind!='stock' and 'jobs.view' in user.permissions)]
@router.get('/search',dependencies=[Depends(permit('jobs','view'))])
def search(q:str,db:DB):return [{'id':j.id,'job_number':j.job_number,'po_number':j.po_number} for j,_customer in svc._jobs(db,q)]
@router.get('/exports/jobs',dependencies=[Depends(permit('jobs','export'))])
def export_jobs(db:DB,user:User,fmt:ExportFormat='csv',q:str=Query('',max_length=200)):
    rows=readable_payload(svc.account_jobs(db,q),user);audit(db,'jobs',user.profile.id,'EXPORT',user.profile.id,after={'filters':q,'rows':len(rows)});return export_file(rows,fmt,'jobs',[key for key in s.AccountJob.model_fields if key not in forbidden_fields(user)])
@router.get('/exports/accounts',dependencies=[Depends(permit('accounts','export'))])
def export_accounts(db:DB,user:User,fmt:ExportFormat='csv',q:str=Query('',max_length=200)):
    rows=[item.model_dump(mode='json') for item in svc.account_jobs(db,q)]
    audit(db,'jobs',user.profile.id,'ACCOUNTS_EXPORT',user.profile.id,after={'filters':q,'rows':len(rows)})
    return export_file(rows,fmt,'accounts',list(s.AccountJob.model_fields))
@router.get('/exports/invoices',dependencies=[Depends(permit('invoices','export'))])
def export_invoices(db:DB,user:User,fmt:ExportFormat='csv',q:str=Query('',max_length=200)):
    rows=[x.model_dump(mode='json') for x in svc.account_invoices(db,q)];audit(db,'invoices',user.profile.id,'EXPORT',user.profile.id,after={'filters':q,'rows':len(rows)});return export_file(rows,fmt,'invoices',list(s.AccountInvoice.model_fields))
@router.get('/exports/stock-transactions',dependencies=[Depends(permit('stores','export'))])
def export_stock(db:DB,user:User,fmt:ExportFormat='csv'):
    from sqlalchemy import select
    from app.models.entities import Job
    from app.models.phase2 import Material, StockTransaction
    columns=['id','txn_type','material_id','material_name','unit_of_measure','job_id','job_number','txn_date','received_qty','accepted_qty','rejected_qty','issued_qty','adjustment_qty','issue_department','grn_number','reason']
    rows=[]
    for txn,material,job in db.execute(select(StockTransaction,Material,Job).join(Material,Material.id==StockTransaction.material_id).outerjoin(Job,Job.id==StockTransaction.job_id).order_by(StockTransaction.txn_date.desc(),StockTransaction.id)):
        row={key:(str(getattr(txn,key)) if getattr(txn,key) is not None else '') for key in columns if hasattr(txn,key)}
        row.update(material_name=material.name,unit_of_measure=material.unit_of_measure,job_number=job.job_number if job else '')
        rows.append(row)
    audit(db,'stock_transactions',user.profile.id,'EXPORT',user.profile.id,after={'rows':len(rows)})
    return export_file(rows,fmt,'stock-transactions',columns)
