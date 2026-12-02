from concurrent.futures import ThreadPoolExecutor
from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.phase2 import Material
from app.schemas.admin import CustomerIn, JobCreate
from app.schemas.phase2 import AdjustmentIn, InwardIn, OutwardIn
from app.services import phase2 as svc
from app.services.admin import save_customer, save_job
from app.services.phase3 import notifications

pytestmark = pytest.mark.integration


def stock_fixture(db):
    customer = save_customer(db,CustomerIn(name='Global stock customer'))
    jobs = [save_job(db,JobCreate(job_number=str(uuid4()),customer_id=customer.id)) for _ in range(2)]
    material = Material(name=str(uuid4()),specification='',make='',unit_of_measure='kg')
    db.add(material)
    db.flush()
    svc.inward(db,InwardIn(material_id=material.id,txn_date=date.today(),received_qty=10,
        accepted_qty=10,rejected_qty=0,grn_number=str(uuid4())))
    return material.id,[job.id for job in jobs]


def issue(material,job):
    return OutwardIn(material_id=material,job_id=job,txn_date=date.today(),issued_qty=8,
        received_by='Team',issue_department='production')


def test_two_jobs_share_one_available_balance(db):
    material,jobs = stock_fixture(db)
    svc.outward(db,issue(material,jobs[0]))
    with pytest.raises(AppError) as error:
        svc.outward(db,issue(material,jobs[1]))
    assert error.value.code == 'INSUFFICIENT_STOCK'
    assert svc.available(db,material) == 2


def test_adjustments_cannot_overdraw_and_notifications_include_them(db):
    material,_ = stock_fixture(db)
    with pytest.raises(AppError) as error:
        svc.adjustment(db,AdjustmentIn(material_id=material,txn_date=date.today(),adjustment_qty=-11,reason='Count'))
    assert error.value.code == 'INSUFFICIENT_STOCK'
    svc.adjustment(db,AdjustmentIn(material_id=material,txn_date=date.today(),adjustment_qty=-10,reason='Count'))
    assert str(material)+'-stock' in {row.id for row in notifications(db)}
    svc.adjustment(db,AdjustmentIn(material_id=material,txn_date=date.today(),adjustment_qty=2,reason='Return'))
    assert str(material)+'-stock' not in {row.id for row in notifications(db)}


def test_concurrent_issues_cannot_overdraw(isolated_database):
    with Session(isolated_database) as session,session.begin():
        material,jobs = stock_fixture(session)
    def withdraw(job):
        try:
            with Session(isolated_database) as session,session.begin():
                svc.outward(session,issue(material,job))
            return 'accepted'
        except AppError as error:
            return error.code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(withdraw,jobs)) == ['INSUFFICIENT_STOCK','accepted']
    with Session(isolated_database) as session:
        assert svc.available(session,material) == 2
