"""Generate download responses without treating user-entered text as formulas."""

import csv
import io
import re
from collections.abc import Mapping, Sequence
from typing import Literal

from fastapi.responses import StreamingResponse
from openpyxl import Workbook  # type: ignore[import-untyped]

ExportFormat = Literal["csv", "xlsx"]


def csv_value(value: object) -> object:
    if isinstance(value, str) and re.fullmatch(r"-?[0-9]+(?:\.[0-9]+)?", value):
        return value
    if isinstance(value, str) and (
        value.startswith(("\t", "\r", "\n")) or value.lstrip().startswith(("=", "+", "-", "@"))
    ):
        return "'" + value
    return value


def export_file(
    rows: Sequence[Mapping[str, object]], fmt: ExportFormat, filename: str, columns: Sequence[str]
) -> StreamingResponse:
    headers = {"Content-Disposition": f'attachment; filename="{filename}.{fmt}"'}
    if fmt == "xlsx":
        workbook = Workbook()
        sheet = workbook.active
        assert sheet is not None
        sheet.title = "Export"
        sheet.append(list(columns))
        for row in rows:
            sheet.append([row.get(column) for column in columns])
            # Explicit string cells preserve the original text, including a leading '='.
            for cell in sheet[sheet.max_row]:
                if isinstance(cell.value, str):
                    cell.data_type = "s"
        sheet.freeze_panes = "A2"
        sheet.auto_filter.ref = sheet.dimensions
        output = io.BytesIO()
        workbook.save(output)
        output.seek(0)
        return StreamingResponse(
            output,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers=headers,
        )
    output_text = io.StringIO(newline="")
    writer = csv.DictWriter(output_text, fieldnames=columns)
    writer.writeheader()
    writer.writerows({column: csv_value(row.get(column)) for column in columns} for row in rows)
    return StreamingResponse(
        iter(["\ufeff" + output_text.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers=headers,
    )
