from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.core.errors import AppError


def today_india() -> date:
    return datetime.now(ZoneInfo("Asia/Kolkata")).date()


def month_range(today: date, offset: int = 0) -> tuple[date, date]:
    index = today.year * 12 + today.month - 1 + offset
    start = date(index // 12, index % 12 + 1, 1)
    index += 1
    return start, date(index // 12, index % 12 + 1, 1)


def sort_parts(sort: str, allowed: set[str]) -> tuple[str, bool]:
    parts = sort.split(":")
    if len(parts) != 2 or parts[0] not in allowed or parts[1] not in {"asc", "desc"}:
        raise AppError(422, "INVALID_SORT", "Unsupported sort field or direction")
    return parts[0], parts[1] == "desc"
