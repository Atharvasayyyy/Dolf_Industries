from uuid import UUID

from fastapi import APIRouter, Depends

from app.deps.db import DB
from app.deps.permissions import require_permission as permit
from app.models.entities import Customer
from app.repositories import admin as repo
from app.schemas import admin as s
from app.services import admin as svc
from app.utils.pagination import Params

router = APIRouter(prefix="/customers", tags=["customers"])


@router.get(
    "", response_model=s.Page[s.CustomerOut], dependencies=[Depends(permit("customers", "view"))]
)
def customers(db: DB, p: Params) -> s.Page[s.CustomerOut]:
    rows, total = repo.list_customers(db, p)
    return s.Page(
        items=[s.CustomerOut.model_validate(r) for r in rows],
        total=total,
        page=p.page,
        page_size=p.page_size,
    )


@router.get(
    "/{uid}", response_model=s.CustomerOut, dependencies=[Depends(permit("customers", "view"))]
)
def detail(uid: UUID, db: DB) -> Customer:
    return repo.get(db, Customer, uid)


@router.post(
    "",
    response_model=s.CustomerOut,
    status_code=201,
    dependencies=[Depends(permit("customers", "create"))],
)
def create(data: s.CustomerIn, db: DB) -> Customer:
    return svc.save_customer(db, data)


@router.put(
    "/{uid}", response_model=s.CustomerOut, dependencies=[Depends(permit("customers", "edit"))]
)
def update(uid: UUID, data: s.CustomerIn, db: DB) -> Customer:
    return svc.save_customer(db, data, uid)


@router.delete(
    "/{uid}", response_model=s.Message, dependencies=[Depends(permit("customers", "delete"))]
)
def remove(uid: UUID, db: DB) -> s.Message:
    svc.delete_customer(db, uid)
    return s.Message(message="Customer removed")
