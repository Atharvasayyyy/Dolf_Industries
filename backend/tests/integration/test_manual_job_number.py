from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.deps.auth import current_user
from app.deps.db import get_db
from app.main import app
from app.schemas.admin import CustomerIn
from app.services.admin import save_customer

pytestmark = pytest.mark.integration


def test_job_number_required_manual_trimmed_and_unique(db,admin):
    customer = save_customer(db,CustomerIn(name='Manual numbering'))
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    try:
        with TestClient(app) as client:
            for number in [None,'','   ']:
                response = client.post('/api/v1/jobs',json={'job_number':number,'customer_id':str(customer.id)})
                assert response.status_code == 422
                assert 'Job Number is required' in response.text
            number = f'101/26-27-{uuid4().hex[:6]}'
            body = {'job_number':f' {number} ','customer_id':str(customer.id)}
            response = client.post('/api/v1/jobs',json=body)
            assert response.status_code == 201
            assert response.json()['job_number'] == number
            with db.begin_nested():
                assert client.post('/api/v1/jobs',json={**body,'job_number':number.lower()}).status_code == 409
    finally:
        app.dependency_overrides.clear()
