"""Capture live PostgreSQL catalogs and the OpenAPI permission dependency map."""

import inspect
import json
import os
from pathlib import Path

from tests.audit.rbac_runtime import environment

os.environ.update(environment())

from fastapi.routing import APIRoute
from sqlalchemy import create_engine, text

from app.main import app

OUT = Path(__file__).resolve().parents[3] / "docs/AUDIT"


def dependencies(node):
    calls = [node.call] if node.call else []
    for child in node.dependencies:
        calls.extend(dependencies(child))
    return calls


def all_routes(routes):
    for route in routes:
        if isinstance(route, APIRoute):
            yield route
        elif getattr(route, "original_router", None):
            yield from all_routes(route.original_router.routes)


def capture():
    engine = create_engine(os.environ["DATABASE_URL"])
    queries = {
        "catalogue": "SELECT module,action FROM permissions ORDER BY module,action",
        "constraints": "SELECT conrelid::regclass::text AS table_name,contype,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid IN ('roles'::regclass,'role_permissions'::regclass,'profiles'::regclass) ORDER BY 1,2,3",
        "indexes": "SELECT tablename,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename IN ('roles','profiles','role_permissions') ORDER BY tablename,indexname",
        "rls": "SELECT relname,relrowsecurity FROM pg_class WHERE oid IN ('roles'::regclass,'permissions'::regclass,'role_permissions'::regclass,'profiles'::regclass,'audit_logs'::regclass) ORDER BY relname",
        "policies": "SELECT tablename,policyname,cmd,qual,with_check FROM pg_policies WHERE schemaname='public' AND tablename IN ('roles','permissions','role_permissions','profiles','audit_logs') ORDER BY tablename,policyname",
        "triggers": "SELECT event_object_table,trigger_name,event_manipulation,action_statement FROM information_schema.triggers WHERE trigger_schema='public' AND event_object_table IN ('roles','role_permissions','profiles','audit_logs') ORDER BY 1,2,3",
        "function": "SELECT proname,prosecdef,proconfig,pg_get_functiondef(oid) AS definition FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('has_permission','current_app_user') ORDER BY proname",
        "system_role": "SELECT r.name,r.is_system,(SELECT count(*) FROM role_permissions WHERE role_id=r.id) AS grants,(SELECT count(*) FROM permissions) AS catalogue FROM roles r WHERE is_system",
    }
    with engine.connect() as db:
        snapshot = {
            name: [dict(row) for row in db.execute(text(sql)).mappings()]
            for name, sql in queries.items()
        }
    (OUT / "evidence").mkdir(parents=True, exist_ok=True)
    before = OUT / "evidence/schema-before.json"
    (before if not before.exists() else OUT / "evidence/schema-current.json").write_text(
        json.dumps(snapshot, indent=2, default=str), encoding="utf-8"
    )
    source_routes = list(all_routes(app.routes))
    lines = [
        "# Live OpenAPI route permission inventory",
        "",
        "| Method | Path | Authentication | Required permission(s) |",
        "|---|---|---|---|",
    ]
    used = set()
    for path, operations in sorted(app.openapi()["paths"].items()):
        for method in sorted(operations):
            if method not in ("get", "post", "put", "patch", "delete"):
                continue
            matches = [
                r for r in source_routes if path.endswith(r.path) and method.upper() in r.methods
            ]
            route = max(matches, key=lambda r: len(r.path))
            calls = dependencies(route.dependant)
            codes = []
            for call in calls:
                if getattr(call, "__name__", "") == "guard":
                    closure = inspect.getclosurevars(call).nonlocals
                    code = f"{closure['module']}.{closure['action']}"
                    codes.append(code)
                    used.add(code)
            auth = any(getattr(c, "__name__", "") == "current_user" for c in calls)
            lines.append(
                f"| {method.upper()} | `{path}` | {'current_user' if auth else 'public'} | {', '.join(codes) or ('own active session' if path.endswith('/auth/me') else 'none')} |"
            )
    catalogue = {f"{p['module']}.{p['action']}" for p in snapshot["catalogue"]}
    lines += ["", "## Catalogue (queried from PostgreSQL)", ""]
    for module in sorted({p["module"] for p in snapshot["catalogue"]}):
        lines.append(
            f"- **{module}**: "
            + ", ".join(p["action"] for p in snapshot["catalogue"] if p["module"] == module)
        )
    lines += [
        "",
        "## Missing route permission codes",
        "",
        ", ".join(sorted(used - catalogue)) or "None.",
        "",
        "## Catalogue codes without a route dependency",
        "",
        ", ".join(sorted(catalogue - used)),
        "",
        "## Record-dependent document gates",
        "",
        "Attachment routes also check the linked record's module read permission and jobs.view for job-linked documents. Archive and restore additionally require the parent module's edit permission. These gates depend on the attachment entity type and are exercised in positive-route-matrix.json; they are additional to the static dependencies above.",
    ]
    (OUT / "RBAC_ROUTES.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(
        f"Captured {sum(1 for line in lines if line.startswith('| ') and not line.startswith('| Method'))} route operations; {len(catalogue)} catalogue permissions; {len(catalogue - used)} codes without endpoint dependency."
    )


if __name__ == "__main__":
    capture()
