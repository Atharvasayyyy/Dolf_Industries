import pytest
from pydantic import ValidationError

from app.schemas.phase2 import PlanIn


@pytest.mark.parametrize('values', [
    {'manufacturing_days':-1}, {'manufacturing_days':'1.5'},
    {'planned_start_date':'2026-12-02','planned_completion_date':'2026-12-01'},
    {'planned_start_date':'2026-12-02','expected_completion_date':'2026-12-01'},
])
def test_invalid_plan(values):
    with pytest.raises(ValidationError):
        PlanIn(**values)


def test_zero_days_and_nullable_dates():
    assert PlanIn(manufacturing_days=0).manufacturing_days == 0
    assert PlanIn(planned_start_date=None).planned_start_date is None
