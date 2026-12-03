from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.models.entities import AuditLog


def record_denial(
    engine: Engine, actor: UUID, target: UUID, table: str, path: str, method: str, code: str
) -> None:
    # A separate transaction survives the rejected request's rollback. Never store
    # the request body, Authorization header or password-bearing query parameters.
    with Session(engine) as db, db.begin():
        db.execute(text("SELECT set_config('app.current_user_id',:id,true)"), {"id": str(actor)})
        db.add(
            AuditLog(
                table_name=table,
                record_id=target,
                actor_id=actor,
                action="RBAC_DENIED",
                before_data={"denied": True},
                after_data={"path": path, "method": method, "code": code},
            )
        )
