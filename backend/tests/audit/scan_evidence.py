"""Verify that known private credentials were not emitted by the audit."""

import json
import tempfile
from pathlib import Path
from zipfile import ZipFile


def check(root: Path, env: dict[str, str]):
    private = json.loads(Path(tempfile.gettempdir(), "dolf-rbac-audit-admin.json").read_text())
    values = {env["SUPABASE_SERVICE_ROLE_KEY"], private["password"]}

    def safe(content: bytes):
        return not any(
            value.encode(encoding) in content
            for value in values
            for encoding in ["utf-8", "utf-16-le"]
        )

    files = list((root / "docs/AUDIT").rglob("*")) + list((root / "frontend/dist").rglob("*"))
    files += [Path(tempfile.gettempdir(), f"dolf-rbac-{name}.log") for name in ["api", "web"]]
    for file in files:
        if not file.is_file():
            continue
        if file.suffix == ".zip":
            with ZipFile(file) as archive:
                if not all(safe(archive.read(entry)) for entry in archive.namelist()):
                    raise RuntimeError(
                        "Private credential found in browser evidence; value withheld"
                    )
        elif not safe(file.read_bytes()):
            raise RuntimeError("Private credential found in audit output; value withheld")
    print(
        "PASS: known private credentials absent from audit artifacts, service logs and production bundle",
        flush=True,
    )
