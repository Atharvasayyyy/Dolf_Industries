"""One command for repeatable isolated RBAC verification. Requires Docker and dependencies."""

import shutil
import subprocess
import sys

from rbac_runtime import BACKEND, ROOT, WORKDIR, environment
from scan_evidence import check


def run(command, cwd, env):
    print("CHECK: " + " ".join(map(str, command)), flush=True)
    subprocess.run(command, cwd=cwd, env=env, check=True)


cli = shutil.which("supabase.cmd") or shutil.which("supabase")
if not cli:
    raise SystemExit("Install Supabase CLI 2.120.0 and start Docker Desktop; see RBAC_RUNBOOK.md")
startup = subprocess.run(
    [
        cli,
        "start",
        "--workdir",
        str(WORKDIR),
        "--exclude",
        "realtime,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor",
    ],
    capture_output=True,
    text=True,
)
if startup.returncode:
    raise SystemExit(
        "Disposable Supabase startup failed; no credentials printed. Check Docker Desktop."
    )
env = environment()
run([sys.executable, "-m", "alembic", "upgrade", "head"], BACKEND, env)
run([sys.executable, "tests/audit/rbac_runtime.py", "bootstrap"], BACKEND, env)
run([sys.executable, "scripts/configure_storage.py"], BACKEND, env)
run([sys.executable, "-m", "ruff", "check", "."], BACKEND, env)
run([sys.executable, "-m", "mypy", "app", "scripts"], BACKEND, env)
run([sys.executable, "-m", "coverage", "run", "-m", "pytest", "-q", "--tb=short"], BACKEND, env)
run([sys.executable, "-m", "coverage", "report"], BACKEND, env)
run([sys.executable, "-m", "tests.audit.rbac_snapshot"], BACKEND, env)
npm = shutil.which("npm.cmd") or "npm"
for args in [
    ("run", "lint"),
    ("run", "typecheck"),
    ("test", "--", "--maxWorkers=1"),
    ("run", "build"),
]:
    run([npm, *args], ROOT / "frontend", env)
for file in (ROOT / "frontend/dist").rglob("*"):
    if file.is_file() and env["SUPABASE_SERVICE_ROLE_KEY"].encode() in file.read_bytes():
        raise SystemExit(
            "FAIL: a service credential was found in the production bundle (value withheld)"
        )
print("PASS: service credential absent from production bundle", flush=True)
run([sys.executable, str(BACKEND / "tests/audit/run_browser.py")], ROOT, env)
check(ROOT, env)
print(
    "All configured RBAC checks passed. Review report coverage before declaring verification.",
    flush=True,
)
