from typing import Annotated

from fastapi import Depends, Query


class ListParams:
    def __init__(
        self,
        page: int = Query(1, ge=1),
        page_size: int = Query(20, ge=1, le=100),
        sort: str = "created_at:desc",
        q: str = Query("", max_length=200),
    ):
        self.page, self.page_size, self.sort, self.q = page, page_size, sort, q


Params = Annotated[ListParams, Depends()]
