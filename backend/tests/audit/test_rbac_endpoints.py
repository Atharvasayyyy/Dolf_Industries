import re
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models.entities import Permission
from tests.audit.test_route_protection import _routes
from tests.audit.test_rbac_security import client, headers, staff

pytestmark=pytest.mark.integration


def test_role_view_can_load_the_dynamic_permission_catalogue(db,admin,client):
    user,_=staff(db,admin,['roles.view'])
    response=client.get('/api/v1/permissions',headers=headers(user))
    assert response.status_code==200
    assert sum(map(len,response.json().values()))==len(db.scalars(select(Permission)).all())


def test_accounts_export_is_a_separate_backend_permission(db,admin,client):
    viewer,_=staff(db,admin,['accounts.view'])
    exporter,_=staff(db,admin,['accounts.view','accounts.export'])
    assert client.get('/api/v1/exports/accounts',headers=headers(viewer)).status_code==403
    response=client.get('/api/v1/exports/accounts',headers=headers(exporter))
    assert response.status_code==200
    assert response.headers['content-type'].startswith('text/csv')
    assert client.get('/api/v1/exports/jobs',headers=headers(exporter)).status_code==403


def test_delete_tag_cannot_be_authorized_by_edit_permission(db,admin,client):
    editor,_=staff(db,admin,['jobs.view','jobs.edit'])
    response=client.delete(f'/api/v1/jobs/{uuid4()}/tags/{uuid4()}',headers=headers(editor))
    assert response.status_code==403
    assert response.json()['error']['message']=='Permission required: jobs.delete'


def test_every_business_route_rejects_anonymous_and_permissionless_users(db,admin,client):
    user,_=staff(db,admin,[])
    failures=[];count=0
    for route in _routes():
        path='/api/v1'+re.sub(r'\{[^}]+\}',str(uuid4()),route.path)
        for method in route.methods:
            if method not in {'GET','POST','PUT','PATCH','DELETE'}:continue
            count+=1
            anonymous=client.request(method,path,json={})
            denied=client.request(method,path,headers=headers(user),json={})
            expected=200 if route.path=='/auth/me' else 403
            if anonymous.status_code!=401 or denied.status_code!=expected:
                failures.append((method,route.path,anonymous.status_code,denied.status_code))
    assert count>=85
    assert not failures,failures
