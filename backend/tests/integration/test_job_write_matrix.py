from datetime import date
from typing import get_args
from uuid import uuid4

import pytest

from app.core.errors import AppError
from app.models.entities import Job, JobTag
from app.schemas.admin import CustomerIn, InvoiceIn, JobCreate, JobIn
from app.schemas.phase2 import DailyUpdateIn, InspectionIn, PlanIn
from app.services import admin as admin_svc
from app.services import phase2 as svc
from app.services.job_rules import WriteScope, assert_job_writable

pytestmark = pytest.mark.integration


@pytest.mark.parametrize('status', ['active','hold','completed','cancelled'])
@pytest.mark.parametrize('scope', ['job','invoice','production_plan','production_update','quality'])
def test_service_write_matrix(db,status,scope):
    customer = admin_svc.save_customer(db,CustomerIn(name='Write matrix'))
    job = admin_svc.save_job(db,JobCreate(job_number=str(uuid4()),customer_id=customer.id))
    tag = JobTag(job_id=job.id,tag_number='Matrix',quantity=1,item_rate=0)
    db.add(tag)
    job.status = status
    db.flush()
    actions = {
        'job':lambda:admin_svc.save_job(db,JobIn(job_number=job.job_number,customer_id=customer.id),job.id),
        'invoice':lambda:admin_svc.save_invoice(db,job.id,InvoiceIn(invoice_number=str(uuid4()),invoice_date=date.today(),amount=1)),
        'production_plan':lambda:svc.save_plan(db,tag.id,PlanIn()),
        'production_update':lambda:svc.daily_update(db,tag.id,DailyUpdateIn(update_date=date.today(),current_status='started')),
        'quality':lambda:svc.inspection(db,tag.id,InspectionIn(inspection_type='in_process',call_raised_date=date.today()))}
    blocked = status == 'cancelled' or status == 'completed' and scope != 'invoice'
    if blocked:
        with pytest.raises(AppError) as error:
            actions[scope]()
        assert (error.value.status,error.value.code,error.value.message) == (
            409,'JOB_READ_ONLY','Reopen this job before making changes')
    else:
        actions[scope]()


@pytest.mark.parametrize('status',['active','hold','completed','cancelled'])
@pytest.mark.parametrize('scope',get_args(WriteScope))
def test_shared_policy_exact_scope_matrix(status,scope):
    job = Job(status=status)
    blocked = status=='cancelled' or status=='completed' and scope in {'job','tag','production','quality','stock_issue'}
    if blocked:
        with pytest.raises(AppError) as error:
            assert_job_writable(job,scope)
        assert error.value.message == 'Reopen this job before making changes'
    else:
        assert_job_writable(job,scope)
