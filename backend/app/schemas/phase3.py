# ruff: noqa
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID
from pydantic import BaseModel, ConfigDict

class S(BaseModel): model_config=ConfigDict(from_attributes=True)
class AccountJob(S):
    id:UUID; job_number:str; customer_name:str; po_number:str|None=None; po_value:Decimal; payment_terms:str|None; invoiced_total:Decimal; invoice_count:int; balance_not_invoiced:Decimal; status:str; delivery_date:date|None
class AccountInvoice(S):
    id:UUID; invoice_number:str; invoice_date:date; amount:Decimal; job_number:str; customer_name:str; job_id:UUID
class AccountsSummary(S): total_po_value:Decimal; total_invoiced:Decimal; total_not_invoiced:Decimal
class ManagementSection(S): count:int; value:Decimal; jobs:list[AccountJob]
class ManagementDashboard(S): total_orders:int=0; completed:int=0; cancelled:int=0; orders_on_hand:ManagementSection; due_this_month:ManagementSection; due_next_month:ManagementSection; due_after_next_month:ManagementSection; not_taken_up:ManagementSection; planned:ManagementSection; in_production:ManagementSection; active:int; hold:int; delayed:int; due_by_month:list[dict]; production_status:list[dict]; order_value_trend:list[dict]
class ProductionDashboard(S): not_taken_up:list[AccountJob]; in_progress:list[dict]; completed:list[AccountJob]; last_month_completed_dispatched:list[AccountJob]; this_month_completed:list[AccountJob]; stage_distribution:list[dict]
class Notification(S): id:str; kind:str; title:str; message:str; href:str; created_at:datetime; job_number:str|None=None; customer_name:str|None=None; delivery_date:date|None=None; read:bool=False
class ExportResponse(S): rows:int; format:str
