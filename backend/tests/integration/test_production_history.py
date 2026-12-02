from datetime import date
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.deps.auth import Principal, current_user
from app.deps.db import get_db
from app.main import app
from app.models.entities import JobTag
from app.schemas.admin import CustomerIn, JobCreate
from app.schemas.phase2 import DailyUpdateIn
from app.services.admin import save_customer, save_job
from app.services.phase2 import daily_update

pytestmark = pytest.mark.integration


def test_daily_history_pagination_dates_and_permission(db, admin):
    customer = save_customer(db, CustomerIn(name='History customer'))
    job = save_job(db, JobCreate(job_number=f'HISTORY-{uuid4()}',customer_id=customer.id))
    tag = JobTag(job_id=job.id,tag_number='H/1',quantity=1,item_rate=0)
    other = JobTag(job_id=job.id,tag_number='H/2',quantity=1,item_rate=0)
    db.add_all([tag,other])
    db.flush()
    for day in (1,2,3):
        daily_update(db,tag.id,DailyUpdateIn(update_date=date(2026,12,day),current_status='started'))
    daily_update(db,other.id,DailyUpdateIn(update_date=date(2026,12,4),current_status='started'))
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    path = f'/api/v1/production/tags/{tag.id}/updates'
    try:
        with TestClient(app) as client:
            response = client.get(path,params={'page_size':1,'page':2})
            assert response.status_code == 200
            assert response.json()['total'] == 3
            assert response.json()['items'][0]['update_date'] == '2026-12-02'
            response = client.get(path,params={'date_from':'2026-12-02','date_to':'2026-12-02'})
            assert response.json()['total'] == 1
            assert client.get(path,params={'date_from':'2026-12-03','date_to':'2026-12-01'}).status_code == 422
            assert client.get(path,params={'page_size':101}).status_code == 422
            assert client.get(f'/api/v1/production/tags/{uuid4()}/updates').status_code == 404
            app.dependency_overrides[current_user] = lambda: Principal(admin.profile,admin.role,frozenset())
            assert client.get(path).status_code == 403
    finally:
        app.dependency_overrides.clear()
