"""Positive route matrix with real Auth, committed PostgreSQL records and private Storage."""

import json
import secrets
from pathlib import Path
from uuid import uuid4

import httpx

from tests.audit.test_rbac_auth import create_staff, login, role
from tests.audit.test_rbac_auth import live as live
from tests.audit.test_rbac_endpoints import route_permissions
from tests.audit.test_route_protection import _routes


def test_every_route_accepts_its_required_permissions_with_valid_records(live):
    client, permissions, admin = live

    def ok(method, path, body=None, auth=None, **kwargs):
        response = client.request(method, "/api/v1" + path, headers=auth, json=body, **kwargs)
        assert 200 <= response.status_code < 300, (
            method,
            path,
            response.status_code,
            response.text,
        )
        return response.json()

    prefix = uuid4().hex[:12]
    today = "2026-12-02"
    customer = ok("POST", "/customers", {"name": "Route matrix " + prefix})
    job_body = {"job_number": "MATRIX-" + prefix, "customer_id": customer["id"], "po_value": 100}
    job = ok("POST", "/jobs", job_body | {"tags": []})
    tag_body = {"tag_number": "MAIN", "quantity": 1, "item_rate": 100}
    tag = ok("POST", f"/jobs/{job['id']}/tags", tag_body)
    invoice_body = {"invoice_number": "INV-" + prefix, "invoice_date": today, "amount": 10}
    invoice = ok("POST", f"/jobs/{job['id']}/invoices", invoice_body)
    supplier_body = {"name": "Supplier " + prefix}
    supplier = ok("POST", "/suppliers", supplier_body)
    material_body = {"name": "Material " + prefix, "unit_of_measure": "kg"}
    material = ok("POST", "/materials", material_body)
    po_body = {
        "po_number": "PO-" + prefix,
        "po_date": today,
        "supplier_id": supplier["id"],
        "job_id": job["id"],
        "items": [],
    }
    po = ok("POST", "/purchase-orders", po_body)
    inward_body = {
        "material_id": material["id"],
        "txn_date": today,
        "received_qty": 100,
        "accepted_qty": 100,
        "rejected_qty": 0,
        "grn_number": "GRN-" + prefix,
    }
    ok("POST", "/stores/inward", inward_body)
    templates = ok("GET", "/production/stages")["items"]
    stage = (
        templates[0]
        if templates
        else ok("POST", "/production/stages", {"name": "Matrix stage " + prefix, "sequence": 1})
    )
    ok("PUT", f"/production/tags/{tag['id']}/plan", {"status": "planned"})
    inspection_body = {
        "inspection_type": "final",
        "call_raised_date": today,
        "call_done_date": today,
        "result": "passed",
    }
    inspection = ok("POST", f"/quality/tags/{tag['id']}/inspections", inspection_body)
    target_role = role(client, permissions, [], "Route target")
    target, _, _ = create_staff(client, target_role["id"], "Route target")
    actor_role = role(
        client, permissions, ["jobs.view", "attachments.view", "attachments.create"], "Route actor"
    )
    actor, email, password = create_staff(client, actor_role["id"], "Route actor")
    session = login(email, password)
    assert session.status_code == 200
    auth = {"Authorization": "Bearer " + session.json()["access_token"]}
    # Storage reservations must belong to the actor that completes the upload.
    content = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"
    attachment_body = {
        "entity_type": "jobs",
        "entity_id": job["id"],
        "job_id": job["id"],
        "file_name": "matrix.pdf",
        "content_type": "application/pdf",
        "size_bytes": len(content),
    }
    attachment = ok("POST", "/attachments/request", attachment_body, auth)["attachment"]
    response = client.put(
        "/api/v1/attachments/" + attachment["id"] + "/content",
        headers=auth | {"Content-Type": "application/pdf"},
        content=content,
    )
    assert response.status_code == 200, response.text
    pending = ok(
        "POST", "/attachments/request", attachment_body | {"file_name": "pending.pdf"}, auth
    )["attachment"]
    evidence = []
    for route in _routes():
        for method in sorted(route.methods & {"GET", "POST", "PUT", "PATCH", "DELETE"}):
            path = route.path
            codes = route_permissions(route.dependant)
            # Linked-document routes additionally require the parent's read scope.
            parent = {"jobs.view"} if path.startswith("/attachments") else set()
            if path.startswith("/attachments") and (
                method == "DELETE" or path.endswith("/restore")
            ):
                parent.add("jobs.edit")
            selected = codes | parent
            ok(
                "PUT",
                f"/roles/{actor_role['id']}",
                {"name": actor_role["name"], "permission_ids": [permissions[c] for c in selected]},
            )
            ids = {"job_id": job["id"], "tag_id": tag["id"], "stage_id": stage["id"]}
            uid = job["id"]
            body = None
            params = {}
            binary = None
            if path.startswith("/attachments"):
                uid = attachment["id"]
                if path == "/attachments":
                    params = {"entity_type": "jobs", "entity_id": job["id"]}
                elif path == "/attachments/contexts":
                    params = {"job_id": job["id"]}
                elif path == "/attachments/request":
                    body = attachment_body | {"file_name": "new.pdf"}
                elif path.endswith("/content"):
                    uid = pending["id"]
                    binary = content
                elif method == "DELETE":
                    body = {"reason": "Matrix authorized archive"}
                elif path.endswith("/restore"):
                    ok("DELETE", f"/attachments/{uid}", {"reason": "Prepare restore scenario"})
                    body = {"reason": "Matrix authorized restore"}
            elif path.startswith("/roles"):
                uid = target_role["id"]
                body = {"name": target_role["name"] + "-updated", "permission_ids": []}
                if method == "POST":
                    body = {"name": "Created-" + uuid4().hex, "permission_ids": []}
                elif method == "DELETE":
                    uid = role(client, permissions, [], "Unused")["id"]
            elif path.startswith("/users"):
                uid = target["id"]
                body = {"name": target["name"], "role_id": target_role["id"], "is_active": True}
                if path.endswith("/reset-password"):
                    body = {"password": secrets.token_urlsafe(24)}
                elif method == "POST":
                    body = {
                        "name": "Matrix created",
                        "email": uuid4().hex + "@rbac.example.com",
                        "password": secrets.token_urlsafe(24),
                        "role_id": target_role["id"],
                    }
                elif method == "DELETE":
                    uid = create_staff(client, target_role["id"], "Delete target")[0]["id"]
            elif "/invoices" in path:
                uid = invoice["id"]
                body = invoice_body
                if method == "POST":
                    body = invoice_body | {"invoice_number": "NEW-" + uuid4().hex}
                elif method == "DELETE":
                    uid = ok(
                        "POST",
                        f"/jobs/{job['id']}/invoices",
                        invoice_body | {"invoice_number": "DELETE-" + uuid4().hex},
                    )["id"]
            elif path.startswith("/jobs"):
                body = job_body
                if path.endswith("/status"):
                    body = {"status": "hold"}
                elif "/tags" in path:
                    body = tag_body | {"tag_number": "TAG-" + uuid4().hex[:8]}
                    if method == "DELETE":
                        ids["tag_id"] = ok("POST", f"/jobs/{job['id']}/tags", body)["id"]
                elif method == "POST" and path == "/jobs":
                    body = job_body | {"job_number": "NEW-" + uuid4().hex, "tags": []}
            elif path.startswith("/customers"):
                uid = customer["id"]
                body = {"name": "Updated client " + prefix}
                if method == "DELETE":
                    uid = ok("POST", "/customers", {"name": "Unused client " + prefix})["id"]
            elif path.startswith("/suppliers"):
                uid = supplier["id"]
                body = supplier_body if method != "POST" else {"name": "NEW-" + uuid4().hex}
            elif path.startswith("/materials"):
                uid = material["id"]
                body = (
                    material_body
                    if method != "POST"
                    else material_body | {"name": "NEW-" + uuid4().hex}
                )
            elif path.startswith("/purchase-orders"):
                uid = po["id"]
                body = po_body
                if method == "POST":
                    body = po_body | {"po_number": "NEW-" + uuid4().hex}
            elif path == "/stores/inward":
                body = inward_body | {"grn_number": "NEW-" + uuid4().hex}
            elif path == "/stores/outward":
                body = {
                    "material_id": material["id"],
                    "job_id": job["id"],
                    "txn_date": today,
                    "issued_qty": 1,
                    "received_by": "Matrix test",
                    "issue_department": "production",
                }
            elif path == "/stores/adjustments":
                body = {
                    "material_id": material["id"],
                    "txn_date": today,
                    "adjustment_qty": 1,
                    "reason": "Matrix return",
                }
            elif path.startswith("/production/stages"):
                uid = stage["id"]
                body = {"name": stage["name"], "sequence": stage["sequence"], "is_active": True}
                if method == "POST":
                    body = {
                        "name": "NEW-" + uuid4().hex,
                        "sequence": max(t["sequence"] for t in ok("GET", "/production/stages")["items"]) + 1,
                        "is_active": True,
                    }
            elif path.startswith("/production/tags"):
                if path.endswith("/plan"):
                    body = {"status": "planned"}
                elif "/stages/" in path:
                    body = {"status": "in_progress", "planned_days": 1}
                elif path.endswith("/updates"):
                    body = {"update_date": today, "current_status": "in_production"}
            elif path.startswith("/quality"):
                uid = inspection["id"]
                body = inspection_body
                if path.endswith("/clearance"):
                    body = None
            elif path == "/search":
                params = {"q": prefix}
            resolved = path
            ids["uid"] = uid
            for name, value in ids.items():
                resolved = resolved.replace("{" + name + "}", value)
            assert "{" not in resolved, ("Unmapped route", method, path)
            if binary is None:
                response = client.request(
                    method,
                    "/api/v1" + resolved,
                    headers=auth,
                    json=body if method not in {"GET", "DELETE"} or body else None,
                    params=params,
                )
            else:
                response = client.request(
                    method,
                    "/api/v1" + resolved,
                    headers=auth | {"Content-Type": "application/pdf"},
                    content=binary,
                )
            assert 200 <= response.status_code < 300, (
                method,
                path,
                sorted(selected),
                response.status_code,
                response.text,
            )
            if path.endswith("/download"):
                downloaded = httpx.get(response.json()["signed_url"], timeout=10)
                assert downloaded.status_code == 200 and downloaded.content == content
            evidence.append(
                {
                    "method": method,
                    "path": path,
                    "required": sorted(codes),
                    "parent_scope": sorted(parent),
                    "status": response.status_code,
                }
            )
    assert len(evidence) >= 90
    out = Path(__file__).resolve().parents[3] / "docs/AUDIT/evidence/positive-route-matrix.json"
    out.write_text(json.dumps(evidence, indent=2), encoding="utf-8")
