"""Keep browser UI evidence, remove network recordings and credential-like strings."""

import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def sanitize(source: Path, target: Path):
    target.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(source) as src, ZipFile(target, "w", ZIP_DEFLATED) as dst:
        for entry in src.infolist():
            content = src.read(entry.filename)
            if entry.filename.endswith(".network"):
                content = b""
            else:
                try:
                    value = content.decode("utf-8")
                except UnicodeDecodeError:
                    pass
                else:
                    value = re.sub(
                        r"eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+",
                        "[REDACTED JWT]",
                        value,
                    )
                    value = re.sub(
                        r'("(?:password|access_token|refresh_token|service_role_key)"\s*:\s*)"[^"]*"',
                        r'\1"[REDACTED]"',
                        value,
                        flags=re.I,
                    )
                    content = value.encode("utf-8")
            dst.writestr(entry.filename, content)
