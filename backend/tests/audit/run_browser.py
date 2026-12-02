"""Run real UI against disposable Supabase, never the shared demo services."""

import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from rbac_runtime import BACKEND, ROOT, environment
from sanitize_trace import sanitize

env = environment()
env["VITE_DEV_API_TARGET"] = "http://127.0.0.1:18000"
env["CORS_ORIGINS"] = '["http://127.0.0.1:15173"]'
processes = []
logs = []
try:
    for label, command, cwd in [
        (
            "api",
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                "18000",
            ],
            BACKEND,
        ),
        (
            "web",
            [
                "node",
                "node_modules/vite/bin/vite.js",
                "--host",
                "127.0.0.1",
                "--port",
                "15173",
                "--strictPort",
            ],
            ROOT / "frontend",
        ),
    ]:
        log = open(Path(tempfile.gettempdir(), f"dolf-rbac-{label}.log"), "w")
        logs.append(log)
        processes.append(
            subprocess.Popen(
                command,
                cwd=cwd,
                env=env,
                stdout=log,
                stderr=log,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
        )
    for port, path in [(18000, "/health"), (15173, "/")]:
        for attempt in range(60):
            if any(p.poll() is not None for p in processes):
                raise RuntimeError("An isolated service failed; inspect private temp logs")
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=1)
                break
            except Exception:
                time.sleep(1)
        else:
            raise RuntimeError("Isolated service readiness timed out")
    result = subprocess.run(
        [
            "node",
            "node_modules/@playwright/test/cli.js",
            "test",
            "--config",
            "playwright.rbac.config.ts",
        ],
        cwd=ROOT / "frontend",
        env=env,
    )
    raise SystemExit(result.returncode)
finally:
    for process in processes:
        process.terminate()
    for process in processes:
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
    for log in logs:
        log.close()
    trace = Path(tempfile.gettempdir(), "dolf-rbac-audit-trace.zip")
    if trace.exists():
        sanitize(trace, ROOT / "docs/AUDIT/e2e-rbac/R4-9-audit-trace.zip")
        trace.unlink()
