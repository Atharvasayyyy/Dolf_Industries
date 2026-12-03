from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.phase2 import Material, PurchaseOrder, Supplier
from app.schemas.phase2 import InwardIn, POIn, POItemIn
from app.services import phase2 as svc

pytestmark = pytest.mark.integration


@pytest.fixture
def receipt_fixture(db):
    supplier = Supplier(name=f'PO supplier {uuid4()}')
    materials = [Material(name=f'PO material {uuid4()}',specification='',make='',unit_of_measure='kg') for _ in range(2)]
    db.add_all([supplier,*materials])
    db.flush()
    data = POIn(po_number=f'PO-{uuid4()}',po_date=date.today(),supplier_id=supplier.id,items=[
        POItemIn(material_id=materials[0].id,quantity=Decimal(5),item_rate=Decimal(1)),
        POItemIn(material_id=materials[0].id,quantity=Decimal(5),item_rate=Decimal(1))])
    po = svc.save_po(db,data)
    return po,data,materials


def receipt(po, material, quantity=5, grn=None):
    return InwardIn(material_id=material.id,purchase_order_id=po.id,txn_date=date.today(),
                    received_qty=quantity,accepted_qty=quantity,rejected_qty=0,grn_number=grn or f'GRN-{uuid4()}')


def test_receipt_requires_ordered_material(db,receipt_fixture):
    po,_,materials = receipt_fixture
    with pytest.raises(AppError) as error:
        svc.inward(db,receipt(po,materials[1]))
    assert error.value.code == 'MATERIAL_NOT_ORDERED'


def test_duplicate_lines_count_receipts_once_and_edit_recomputes(db,receipt_fixture):
    po,data,materials = receipt_fixture
    svc.inward(db,receipt(po,materials[0],5))
    out = svc.po_out(db,po)
    assert out.received_quantity == 5
    assert out.pending_quantity == 5
    assert sum(x.received_qty for x in out.items) == 5
    assert po.status == 'partially_received'
    svc.inward(db,receipt(po,materials[0],5))
    assert po.status == 'closed'
    with pytest.raises(AppError) as error:
        svc.inward(db,receipt(po,materials[0],1))
    assert error.value.code == 'RECEIPT_EXCEEDS_ORDERED'
    data.items.append(POItemIn(material_id=materials[1].id,quantity=Decimal(3),item_rate=Decimal(1)))
    svc.save_po(db,data,po.id)
    assert po.status == 'partially_received'
    svc.inward(db,receipt(po,materials[1],3))
    assert po.status == 'closed'


def test_grn_trim_required_and_database_case_uniqueness(db,receipt_fixture):
    po,_,materials = receipt_fixture
    with pytest.raises(ValidationError):
        receipt(po,materials[0],1,'   ')
    ref = f'GRN-{uuid4()}'
    assert svc.inward(db,receipt(po,materials[0],1,f' {ref} ')).grn_number == ref
    with pytest.raises(IntegrityError),db.begin_nested():
        svc.inward(db,receipt(po,materials[0],1,ref.lower()))
    with pytest.raises(IntegrityError),db.begin_nested():
        db.add(Supplier(name=po.po_number))
        db.add(Supplier(name=po.po_number.lower()))
        db.flush()
    with pytest.raises(IntegrityError),db.begin_nested():
        db.add(PurchaseOrder(po_number=po.po_number.lower(),po_date=date.today(),supplier_id=po.supplier_id,status='open'))
        db.flush()


def test_concurrent_receipts_cannot_exceed_po(isolated_database):
    with Session(isolated_database) as session, session.begin():
        supplier = Supplier(name='Concurrent supplier')
        material = Material(name='Concurrent material',specification='',make='',unit_of_measure='kg')
        session.add_all([supplier,material])
        session.flush()
        po = svc.save_po(session,POIn(po_number='Concurrent PO',po_date=date.today(),supplier_id=supplier.id,
            items=[POItemIn(material_id=material.id,quantity=Decimal(10),item_rate=Decimal(1))]))
        requests = [receipt(po,material,8) for _ in range(2)]
    def receive(data):
        try:
            with Session(isolated_database) as session, session.begin():
                svc.inward(session,data)
            return 'accepted'
        except AppError as error:
            return error.code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(receive,requests)) == ['RECEIPT_EXCEEDS_ORDERED','accepted']


@pytest.mark.parametrize("quantity", [0, 5])
def test_po_edit_cannot_remove_received_quantity(db, receipt_fixture, quantity):
    po, data, materials = receipt_fixture
    svc.inward(db, receipt(po, materials[0], 8))
    changed = data.model_copy(deep=True)
    changed.items = [POItemIn(material_id=materials[0].id, quantity=Decimal(quantity), item_rate=Decimal(1))] if quantity else []
    with pytest.raises(AppError) as error:
        svc.save_po(db, changed, po.id)
    assert error.value.code == "RECEIPT_EXCEEDS_ORDERED"
    assert svc.po_out(db, po).pending_quantity == 2


def test_receipt_rejects_zero_ordered_quantity(db, receipt_fixture):
    po, data, materials = receipt_fixture
    with pytest.raises(ValidationError):
        POItemIn(material_id=materials[0].id, quantity=Decimal(0), item_rate=Decimal(1))
    data.items = []  # Valid empty PO: grouped ordered quantity is zero.
    svc.save_po(db, data, po.id)
    with pytest.raises(AppError) as error:
        svc.inward(db, receipt(po, materials[0], 1))
    assert error.value.code == "MATERIAL_NOT_ORDERED"
