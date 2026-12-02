import logging
import time
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from starlette.responses import JSONResponse, Response

from app.api.v1 import (
    access,
    attachments,
    audit,
    customers,
    dashboard,
    invoices,
    jobs,
    phase2,
    phase3,
)
from app.core.config import settings
from app.core.errors import install_errors
from app.core.logging import configure_logging
from app.deps.db import get_db
from app.schemas.admin import ErrorResponse, Message
from app.services.readiness import migration_matches

configure_logging()
app = FastAPI(
    title="Dolphine Manufacturing",
    version="1.0.0",
    responses={
        401: {"model": ErrorResponse},
        403: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
    },
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID", "Content-Disposition"],
)
install_errors(app)


@app.middleware("http")
async def request_log(request: Request, call_next: object) -> Response:
    from collections.abc import Awaitable, Callable
    from typing import cast

    request.state.request_id = str(uuid4())
    start = time.monotonic()
    response = await cast(Callable[[Request], Awaitable[Response]], call_next)(request)
    actor = getattr(request.state, "actor_id", None)
    engine = getattr(request.state, "audit_engine", None)
    if (
        response.status_code == 403
        and actor
        and engine
        and request.url.path.startswith(("/api/v1/roles", "/api/v1/users"))
    ):
        from starlette.concurrency import run_in_threadpool

        from app.services.denial_audit import record_denial

        try:
            target = UUID(str(request.path_params.get("uid", actor)))
            route = getattr(request.scope.get("route"), "path", request.url.path)
            table = "roles" if "/roles" in request.url.path else "profiles"
            await run_in_threadpool(
                record_denial,
                engine,
                actor,
                target,
                table,
                route,
                request.method,
                getattr(request.state, "denial_code", "FORBIDDEN"),
            )
        except Exception:
            logging.getLogger("app").error(
                "rbac_denial_audit_failed", extra={"request_id": request.state.request_id}
            )
    response.headers["X-Request-ID"] = request.state.request_id
    logging.getLogger("app").info(
        "%s %s %d %.3fs",
        request.method,
        request.url.path,
        response.status_code,
        time.monotonic() - start,
        extra={"request_id": request.state.request_id},
    )
    return response


@app.get("/health", response_model=Message)
def health() -> Message:
    return Message(message="ok")


@app.get('/health/ready')
def ready(db: Session = Depends(get_db)) -> JSONResponse:
    matches = migration_matches(db)
    return JSONResponse({'status':'ok' if matches else 'migration_mismatch'},
                        status_code=200 if matches else 503)


for router in (
    access.router,
    customers.router,
    jobs.router,
    invoices.router,
    audit.router,
    dashboard.router,
    phase2.router,
    phase3.router,
    attachments.router,
):
    app.include_router(router, prefix="/api/v1")
