from collections.abc import Callable

from app.core.errors import AppError
from app.deps.auth import Principal, User


def require_permission(module: str, action: str) -> Callable[..., Principal]:
    def guard(user: User) -> Principal:
        if f"{module}.{action}" not in user.permissions:
            raise AppError(403, "FORBIDDEN", f"Permission required: {module}.{action}")
        return user

    return guard
