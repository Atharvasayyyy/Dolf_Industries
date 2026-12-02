from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from app.core.db import SessionLocal


def get_db() -> Iterator[Session]:
    with SessionLocal() as session, session.begin():
        yield session


DB = Annotated[Session, Depends(get_db, scope="function")]
