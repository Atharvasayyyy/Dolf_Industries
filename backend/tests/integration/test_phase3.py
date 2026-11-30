# ruff: noqa
from decimal import Decimal
from datetime import date
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.entities import Invoice
from app.schemas.admin import CustomerIn, InvoiceIn, JobCreate
from app.services.admin import save_customer, save_invoice, save_job
from app.services.phase3 import account_jobs, management
from app.utils.filtering import today_india

pytestmark = pytest.mark.integration

def test_accounts_derived_totals_and_management_sections(db: Session):
    customer=save_customer(db,CustomerIn(name='Accounts fixture'))
    job=save_job(db,JobCreate(job_number='P3-ACCOUNTS',customer_id=customer.id,po_value=Decimal('1000'),delivery_date=today_india()))
    save_invoice(db,job.id,InvoiceIn(invoice_number='P3-INV',invoice_date=today_india(),amount=Decimal('250')))
    rows=account_jobs(db,q='P3-ACCOUNTS')
    assert rows[0].invoiced_total==Decimal('250.00')
    assert rows[0].balance_not_invoiced==Decimal('750.00')
    dashboard=management(db)
    assert dashboard.orders_on_hand.count>=1
    assert dashboard.due_this_month.count>=1
