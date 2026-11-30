# ruff: noqa
import csv
import io
from datetime import date
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from app.deps.auth import User
from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.schemas import phase3 as s
from app.services import phase3 as svc
from app.services.admin import audit

router=APIRouter(tags=['phase3'])
@router.get('/accounts/jobs',response_model=list[s.AccountJob],dependencies=[Depends(permit('accounts','view'))])
def accounts_jobs(db:DB,q:str='',customer_id=None,status=None,date_from:date|None=None,date_to:date|None=None):return svc.account_jobs(db,q,customer_id,status,date_from,date_to)
@router.get('/accounts/invoices',response_model=list[s.AccountInvoice],dependencies=[Depends(permit('accounts','view'))])
def accounts_invoices(db:DB,q:str='',customer_id=None,date_from:date|None=None,date_to:date|None=None):return svc.account_invoices(db,q,customer_id,date_from,date_to)
@router.get('/accounts/summary',response_model=s.AccountsSummary,dependencies=[Depends(permit('accounts','view'))])
def accounts_summary(db:DB):
    rows=svc.account_jobs(db);return s.AccountsSummary(total_po_value=sum((x.po_value for x in rows),0),total_invoiced=sum((x.invoiced_total for x in rows),0),total_not_invoiced=sum((x.balance_not_invoiced for x in rows),0))
@router.get('/dashboards/management',response_model=s.ManagementDashboard,dependencies=[Depends(permit('dashboard','view'))])
def management(db:DB):return svc.management(db)
@router.get('/dashboards/production',response_model=s.ProductionDashboard,dependencies=[Depends(permit('dashboard','view'))])
def production(db:DB):return svc.production(db)
@router.get('/notifications',response_model=list[s.Notification],dependencies=[Depends(permit('dashboard','view'))])
def notifications(db:DB):return svc.notifications(db)
@router.get('/search',dependencies=[Depends(permit('jobs','view'))])
def search(q:str,db:DB):return [{'id':j.id,'job_number':j.job_number,'po_number':j.po_number} for j in svc._jobs(db,q)]
def _export(rows:list[dict],fmt:str,filename:str):
    if fmt=='xlsx':
        wb=Workbook();ws=wb.active;ws.append(list(rows[0]) if rows else ['No records']);[ws.append(list(x.values())) for x in rows];out=io.BytesIO();wb.save(out);out.seek(0);return StreamingResponse(out,media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',headers={'Content-Disposition':f'attachment; filename={filename}.xlsx'})
    out=io.StringIO();writer=csv.DictWriter(out,fieldnames=list(rows[0]) if rows else ['message']);writer.writeheader();writer.writerows(rows);return StreamingResponse(iter([out.getvalue()]),media_type='text/csv',headers={'Content-Disposition':f'attachment; filename={filename}.csv'})
@router.get('/exports/jobs',dependencies=[Depends(permit('jobs','export'))])
def export_jobs(db:DB,user:User,fmt:str='csv',q:str=''):
    rows=[x.model_dump(mode='json') for x in svc.account_jobs(db,q)];audit(db,'jobs',user.profile.id,'EXPORT',user.profile.id,after={'filters':q,'rows':len(rows)});return _export(rows,fmt,'jobs')
@router.get('/exports/invoices',dependencies=[Depends(permit('invoices','export'))])
def export_invoices(db:DB,user:User,fmt:str='csv',q:str=''):
    rows=[x.model_dump(mode='json') for x in svc.account_invoices(db,q)];audit(db,'invoices',user.profile.id,'EXPORT',user.profile.id,after={'filters':q,'rows':len(rows)});return _export(rows,fmt,'invoices')
@router.get('/exports/stock-transactions',dependencies=[Depends(permit('stores','export'))])
def export_stock(db:DB,user:User,fmt:str='csv'):
    from app.models.phase2 import StockTransaction
    rows=[{k:v for k,v in {'id':str(x.id),'txn_type':x.txn_type,'material_id':str(x.material_id),'job_id':str(x.job_id) if x.job_id else '', 'txn_date':str(x.txn_date),'accepted_qty':str(x.accepted_qty or ''),'issued_qty':str(x.issued_qty or '')}.items()} for x in db.query(StockTransaction).all()];audit(db,'stock_transactions',user.profile.id,'EXPORT',user.profile.id,after={'rows':len(rows)});return _export(rows,fmt,'stock-transactions')
