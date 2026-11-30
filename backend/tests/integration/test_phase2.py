from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.entities import JobTag
from app.models.phase2 import Material
from app.schemas.admin import JobCreate, TagIn
from app.schemas.phase2 import InspectionIn, InwardIn, OutwardIn
from app.services import phase2 as svc
from app.services.admin import save_customer, save_job
from app.utils.filtering import today_india

pytestmark = pytest.mark.integration

def setup_job(db: Session):
    c = save_customer(db, __import__('app.schemas.admin', fromlist=['CustomerIn']).CustomerIn(name='Phase2 customer'))
    job = save_job(db, JobCreate(job_number=f'P2-{uuid4()}', customer_id=c.id, tags=[TagIn(tag_number='P2A', quantity=Decimal('1'), item_rate=Decimal('1'))]))
    return db.scalar(select(JobTag).where(JobTag.job_id == job.id))

def test_ledger_rejection_math_and_overissue(db: Session):
    material = Material(name=f'M-{uuid4()}', specification='', make='', unit_of_measure='kg')
    db.add(material)
    db.flush()
    inward = svc.inward(db, InwardIn(material_id=material.id, txn_date=today_india(), received_qty=Decimal('10'), accepted_qty=Decimal('8'), rejected_qty=Decimal('2'), rejection_reason='damaged', grn_number=f'GRN-{uuid4()}'))
    assert inward.accepted_qty == Decimal('8')
    tag = setup_job(db)
    svc.outward(db, OutwardIn(material_id=material.id, job_id=tag.job_id, txn_date=today_india(), issued_qty=Decimal('8'), received_by='Team', issue_department='production'))
    with pytest.raises(AppError) as error:
        svc.outward(db, OutwardIn(material_id=material.id, job_id=tag.job_id, txn_date=today_india(), issued_qty=Decimal('1'), received_by='Team', issue_department='production'))
    assert error.value.code == 'INSUFFICIENT_STOCK'

def test_clearance_requires_passed_final(db: Session, admin):
    tag = setup_job(db)
    with pytest.raises(AppError) as error:
        svc.clearance(db, tag.id, admin.profile.id)
    assert error.value.code == 'FINAL_INSPECTION_REQUIRED'
    svc.inspection(db, tag.id, InspectionIn(inspection_type='final', call_raised_date=today_india(), result='passed'))
    row = svc.clearance(db, tag.id, admin.profile.id)
    assert row.cleared is True
