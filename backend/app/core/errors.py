import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse


class AppError(Exception):
    def __init__(self, status: int, code: str, message: str, details: object = None):
        self.status, self.code, self.message, self.details = status, code, message, details


def install_errors(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error(request: Request, exc: AppError) -> JSONResponse:
        if exc.status == 403:
            request.state.denial_code = exc.code
        return JSONResponse(
            status_code=exc.status,
            content={"error": {"code": exc.code, "message": exc.message, "details": exc.details}},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [
            {"field": ".".join(map(str, e["loc"][1:])), "message": e["msg"]} for e in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Please check the submitted fields",
                    "details": errors,
                }
            },
        )

    @app.exception_handler(IntegrityError)
    async def integrity_error(request: Request, exc: IntegrityError) -> JSONResponse:
        constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", "")
        messages = {
            "jobs_number_ci": "Job Number already exists (case-insensitive)",
            "tags_number_ci": "Tag Number already exists in this job",
            "invoices_number_ci": "Invoice Number already exists",
            "roles_name_ci": "Role name already exists (case-insensitive)",
            "profiles_email_ci": "A staff account already uses this email",
        }
        messages.update(
            {
                "grn_number_ci": "GRN Number already exists (case-insensitive)",
                "po_number_ci": "PO Number already exists (case-insensitive)",
                "suppliers_name_ci": "Supplier name already exists (case-insensitive)",
            }
        )
        details = (
            [{"field": "name", "message": messages[constraint]}]
            if constraint == "roles_name_ci"
            else None
        )
        return JSONResponse(
            status_code=409,
            content={
                "error": {
                    "code": "CONFLICT",
                    "message": messages.get(constraint, "Record conflicts with existing data"),
                    "details": details,
                }
            },
        )

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": "HTTP_ERROR", "message": str(exc.detail), "details": None}},
        )

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logging.getLogger("app").error(
            "request_failed", extra={"request_id": getattr(request.state, "request_id", "")}
        )
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": "Unexpected server error",
                    "details": None,
                }
            },
        )
