from datetime import date, datetime, timezone
from uuid import uuid4

import pytest

from app.schemas.admin import CustomerIn, JobCreate, StatusIn
from app.services import admin as svc
from app.services.phase3 import notifications

pytestmark = pytest.mark.integration


def test_completion_timestamp_set_and_cleared_on_reopen(db,admin):
    customer = svc.save_customer(db,CustomerIn(name='Completion'))
    job = svc.save_job(db,JobCreate(job_number=str(uuid4()),customer_id=customer.id))
    before = datetime.now(timezone.utc)
    svc.change_status(db,job.id,StatusIn(status='completed',override_reason='Client collection'),admin.profile.id)
    assert job.completed_at >= before
    svc.change_status(db,job.id,StatusIn(status='active',reopen=True),admin.profile.id)
    assert job.completed_at is None


def test_dispatched_job_has_no_due_notification(db,monkeypatch):
    monkeypatch.setattr('app.services.phase3.today_india',lambda:date(2026,12,2))
    customer = svc.save_customer(db,CustomerIn(name='Notifications'))
    job = svc.save_job(db,JobCreate(job_number=str(uuid4()),customer_id=customer.id,delivery_date=date(2026,12,3)))
    assert str(job.id)+'-due' in {row.id for row in notifications(db)}
    svc.dispatch(db,job.id)
    assert str(job.id)+'-due' not in {row.id for row in notifications(db)}
