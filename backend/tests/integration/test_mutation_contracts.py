"""Loaded output is projected onto each mutation's input contract before saving."""
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.deps.auth import current_user
from app.deps.db import get_db
from app.main import app
from app.schemas import admin as a
from app.schemas import phase2 as p

pytestmark = pytest.mark.integration


def test_load_edit_save_contracts(db, admin):
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    prefix = uuid4().hex
    try:
        with TestClient(app) as client:
            def cycle(path, body, schema, change, *, create_method='POST', update_path=None):
                created = client.request(create_method,'/api/v1'+path,json=body)
                assert created.status_code in (200,201), created.text
                loaded = created.json()
                payload = {key:loaded[key] for key in schema.model_fields if key in loaded}
                if schema is p.POIn:
                    payload['items'] = [{key:item[key] for key in p.POItemIn.model_fields} for item in loaded['items']]
                payload.update(change)
                saved = client.put('/api/v1'+(update_path or path+'/'+loaded['id']),json=payload)
                assert saved.status_code == 200, saved.text
                for key,value in change.items():
                    assert saved.json()[key] == value
                # Strict API contracts must continue to reject output metadata.
                rejected = client.put('/api/v1'+(update_path or path+'/'+loaded['id']),json={**payload,'created_at':loaded['created_at']})
                assert rejected.status_code == 422
                return saved.json()

            customer = cycle('/customers',{'name':prefix,'email':None},a.CustomerIn,{'name':prefix+' edited'})
            job = cycle('/jobs',{'job_number':prefix,'customer_id':customer['id'],'po_date':None,'delivery_date':None},a.JobIn,{'notes':'Job edited'})
            tag = cycle(f"/jobs/{job['id']}/tags",{'tag_number':'T/1','quantity':1,'item_rate':0},a.TagIn,{'item_description':'Tag edited'})
            supplier = cycle('/suppliers',{'name':prefix},p.SupplierIn,{'contact_person':'Supplier edited'})
            material = cycle('/materials',{'name':prefix,'unit_of_measure':'kg'},p.MaterialIn,{'make':'Material edited'})
            cycle('/purchase-orders',{'po_number':prefix,'po_date':'2026-12-02','supplier_id':supplier['id'],
                  'items':[{'material_id':material['id'],'quantity':10,'item_rate':1}]},p.POIn,{'notes':'PO edited'})
            cycle(f"/jobs/{job['id']}/invoices",{'invoice_number':prefix,'invoice_date':'2026-12-02','amount':1},a.InvoiceIn,{'notes':'Invoice edited'})
            cycle(f"/production/tags/{tag['id']}/plan",{'manufacturing_days':0,'planned_start_date':None},p.PlanIn,
                  {'material_remarks':'Plan edited'},create_method='PUT',update_path=f"/production/tags/{tag['id']}/plan")
            cycle(f"/quality/tags/{tag['id']}/inspections",{'inspection_type':'in_process','call_raised_date':'2026-12-02'},
                  p.InspectionIn,{'remarks':'Inspection edited'})
    finally:
        app.dependency_overrides.clear()
