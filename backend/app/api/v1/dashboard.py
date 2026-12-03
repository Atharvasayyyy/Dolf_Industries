from fastapi import APIRouter, Depends

from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.schemas.admin import Overview
from app.services.admin import overview

router = APIRouter(tags=["dashboard"])


@router.get(
    "/dashboards/admin-overview",
    response_model=Overview,
    dependencies=[Depends(permit("dashboard", "view")), Depends(permit("jobs", "view"))],
)
def admin_overview(db: DB) -> Overview:
    return overview(db)
