# ruff: noqa
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID
from pydantic import BaseModel, ConfigDict

class S(BaseModel): model_config=ConfigDict(from_attributes=True)
class AccountJob(S):
    id:UUID; job_number:str; customer_name:str; po_number:str|None=None; po_value:Decimal; payment_terms:str|None; invoiced_total:Decimal; invoice_count:int; balance_not_invoiced:Decimal; status:str; delivery_date:date|None
    customer_id:UUID|None=None
class AccountInvoice(S):
    id:UUID; invoice_number:str; invoice_date:date; amount:Decimal; job_number:str; customer_name:str; job_id:UUID; notes:str|None=None
    status:str|None=None; delivery_date:date|None=None
class AccountsSummary(S):
    total_po_value:Decimal; total_invoiced:Decimal; total_not_invoiced:Decimal
    total_jobs:int=0; invoice_count:int=0; active_jobs:int=0; completed_jobs:int=0; next_delivery:date|None=None
    matching_invoice_count:int=0; matching_invoice_value:Decimal=Decimal(0)
class AccountClient(S): id:UUID; name:str
class JobSearchHit(S): id:UUID; job_number:str; po_number:str|None; customer_name:str
class MaterialConsumption(S): unit:str; quantity:Decimal
class DashboardJob(AccountJob):
    customer_id:UUID; updated_at:datetime; dispatched_at:datetime|None; completed_at:datetime|None
    production_state:str; current_stages:list[str]; material_consumption:list[MaterialConsumption]
    days_since_started:int|None; stages_done:int; stages_total:int; progress_percent:int
class ManagementSection(S): count:int; value:Decimal; jobs:list[DashboardJob]
class ManagementDashboard(S):
    total_orders:int; total_po_value:Decimal; completed:int; cancelled:int; active:int; hold:int; delayed:int
    orders_on_hand:ManagementSection; due_this_month:ManagementSection; due_next_month:ManagementSection; due_after_next_month:ManagementSection
    overdue:ManagementSection; unscheduled:ManagementSection; not_taken_up:ManagementSection; planned:ManagementSection; in_production:ManagementSection; production_finished:ManagementSection
    completed_last_month_dispatched:ManagementSection; completed_this_month:ManagementSection; completion_date_unknown:int
    all_jobs:list[DashboardJob]; recent_jobs:list[DashboardJob]; status_distribution:list[dict]
    due_by_month:list[dict]; production_status:list[dict]; order_value_by_due_month:list[dict]
    clients:list[dict]; departments:list[str]; as_of:date; generated_at:datetime
class ProductionDashboard(S): not_taken_up:list[AccountJob]; in_progress:list[dict]; completed:list[AccountJob]; last_month_completed_dispatched:list[AccountJob]; this_month_completed:list[AccountJob]; stage_distribution:list[dict]
class Notification(S): id:str; kind:str; title:str; message:str; href:str; created_at:datetime; job_number:str|None=None; customer_name:str|None=None; delivery_date:date|None=None; read:bool=False
class ExportResponse(S): rows:int; format:str
