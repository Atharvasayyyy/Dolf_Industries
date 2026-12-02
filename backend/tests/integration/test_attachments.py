import io
import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4
from zipfile import ZipFile

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import settings
from app.core.errors import AppError
from app.deps.auth import Principal, current_user
from app.deps.db import get_db
from app.main import app
from app.models.entities import AuditLog, Customer, Job, JobTag, Profile
from app.models.phase2 import Attachment, QualityInspection
from app.schemas.attachments import AttachmentRequest
from app.services import attachments as svc

pytestmark = pytest.mark.integration
PDF = b"%PDF-1.4\n1 0 obj <</Type /Catalog>> endobj\n%%EOF\n"


class Storage:
    def __init__(self):
        self.objects = {}
        self.fail = False
        self.uploads = 0
        self.removes = 0
        self.signs = 0

    def upload(self, path, content, options):
        self.uploads += 1
        if self.fail or path in self.objects:
            raise RuntimeError("Provider failure")
        assert options["upsert"] == "false"
        self.objects[path] = content

    def download(self, path):
        return self.objects[path]

    def remove(self, paths):
        self.removes += 1

    def create_signed_url(self, path, expires, options):
        self.signs += 1
        if self.fail:
            raise RuntimeError("Provider failure")
        assert expires == 120
        return {
            "signedURL": settings.supabase_url.rstrip("/")
            + "/storage/v1/object/sign/job-files/"
            + path
            + "?token=TEST"
        }


@pytest.fixture
def documents(db, admin, monkeypatch):
    customer = Customer(name="Documents " + uuid4().hex)
    db.add(customer)
    db.flush()
    job = Job(job_number="DOC-" + uuid4().hex, customer_id=customer.id, status="active", po_value=0)
    other = Job(
        job_number="DOC-" + uuid4().hex, customer_id=customer.id, status="active", po_value=0
    )
    db.add_all([job, other])
    db.flush()
    tag = JobTag(job_id=job.id, tag_number="DRAWING", quantity=1, item_rate=0)
    db.add(tag)
    db.flush()
    inspection = QualityInspection(
        job_tag_id=tag.id,
        inspection_type="final",
        call_raised_date=datetime.now().date(),
        result="passed",
    )
    db.add(inspection)
    db.flush()
    storage = Storage()
    monkeypatch.setattr(svc, "private_bucket", lambda: storage)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[current_user] = lambda: admin
    yield job, other, tag, inspection, storage
    app.dependency_overrides.clear()


def payload(job, **kwargs):
    return dict(
        entity_type="jobs",
        entity_id=str(job.id),
        job_id=str(job.id),
        file_name="order.pdf",
        content_type="application/pdf",
        size_bytes=len(PDF),
        **kwargs,
    )


def test_upload_is_verified_before_listing_and_download_is_signed(db, admin, documents):
    job, _, _, _, storage = documents
    with TestClient(app) as client:
        result = client.post("/api/v1/attachments/request", json=payload(job))
        assert result.status_code == 200, result.text
        ticket = result.json()
        uid = ticket["attachment"]["id"]
        assert ticket["upload_url"] == f"/attachments/{uid}/content"
        assert "storage_path" not in ticket["attachment"]
        assert (
            client.get(
                "/api/v1/attachments", params={"entity_type": "jobs", "entity_id": str(job.id)}
            ).json()['items']
            == []
        )
        assert client.get(f"/api/v1/attachments/{uid}/download").status_code == 404
        uploaded = client.put(
            "/api/v1" + ticket["upload_url"],
            content=PDF,
            headers={"Content-Type": "application/pdf"},
        )
        assert uploaded.status_code == 200, uploaded.text
        assert uploaded.json()["upload_status"] == "ready"
        assert uploaded.json()["uploaded_by_name"] == admin.profile.name
        listed = client.get(
            "/api/v1/attachments", params={"entity_type": "jobs", "entity_id": str(job.id)}
        ).json()['items']
        assert [item["id"] for item in listed] == [uid]
        assert listed[0]["uploaded_at"]
        link = client.get(f"/api/v1/attachments/{uid}/download")
        assert link.status_code == 200 and link.json()["expires_in"] == 120
        assert link.headers["cache-control"] == "no-store"
        assert "/storage/v1/object/sign/" in link.json()["signed_url"]
        assert client.get(f"/api/v1/attachments/{uid}/download?preview=true").status_code == 200
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=PDF,
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 200
        )
        assert storage.uploads == 1  # Idempotent retry does not overwrite.
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=PDF.replace(b"Catalog", b"Changed"),
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 409
        )
        audits = db.scalars(
            select(AuditLog).where(
                AuditLog.action == "ATTACHMENT_UPLOADED", AuditLog.job_id == job.id
            )
        ).all()
        assert len(audits) == 1


def test_cross_record_module_permissions_uploader_and_job_mismatch(db, admin, documents):
    job, other, tag, inspection, storage = documents
    with TestClient(app) as client:
        bad = payload(job)
        bad["job_id"] = str(other.id)
        assert client.post("/api/v1/attachments/request", json=bad).status_code == 422
        request = payload(job)
        request.update(entity_type="quality_inspections", entity_id=str(inspection.id))
        ticket = client.post("/api/v1/attachments/request", json=request).json()
        uid = ticket["attachment"]["id"]
        viewer = Principal(
            admin.profile,
            admin.role,
            frozenset({"attachments.view", "attachments.create", "jobs.view"}),
        )
        app.dependency_overrides[current_user] = lambda: viewer
        assert client.get(f"/api/v1/attachments/{uid}/download").status_code == 403
        assert (
            client.get(
                "/api/v1/attachments",
                params={"entity_type": "quality_inspections", "entity_id": str(inspection.id)},
            ).status_code
            == 403
        )
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=PDF,
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 403
        )
        assert storage.uploads == storage.signs == 0
        assert client.post("/api/v1/attachments/request", json=request).status_code == 403
        app.dependency_overrides[current_user] = lambda: admin
        plain = client.post("/api/v1/attachments/request", json=payload(job)).json()
        another = Profile(
            id=uuid4(),
            name="Other uploader",
            email=uuid4().hex + "@example.com",
            role_id=admin.role.id,
        )
        db.add(another)
        db.flush()
        app.dependency_overrides[current_user] = lambda: Principal(
            another, admin.role, admin.permissions
        )
        assert (
            client.put(
                "/api/v1" + plain["upload_url"],
                content=PDF,
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 403
        )
        app.dependency_overrides[current_user] = lambda: Principal(
            admin.profile, admin.role, frozenset({"jobs.view"})
        )
        assert (
            client.get(
                "/api/v1/attachments", params={"entity_type": "jobs", "entity_id": str(job.id)}
            ).status_code
            == 403
        )


def test_validation_expiry_and_storage_failure_preserve_retry(db, admin, documents):
    job, _, _, _, storage = documents
    with TestClient(app) as client:
        for updates in [
            {"file_name": "../../order.pdf"},
            {"file_name": "order.exe"},
            {"content_type": "text/html"},
            {"size_bytes": 0},
            {"size_bytes": svc.MAX_SIZE + 1},
            {"entity_type": "arbitrary"},
        ]:
            request = payload(job)
            request.update(updates)
            assert client.post("/api/v1/attachments/request", json=request).status_code == 422
        ticket = client.post("/api/v1/attachments/request", json=payload(job)).json()
        uid = ticket["attachment"]["id"]
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=b"x" * len(PDF),
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=PDF[:-1],
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=PDF + b"X",
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 413
        )
        storage.fail = True
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=PDF,
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 503
        )
        assert db.get(Attachment, uid).upload_status == "pending"
        storage.fail = False
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=PDF,
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 200
        )
        storage.fail = True
        assert client.get(f"/api/v1/attachments/{uid}/download").status_code == 503
        storage.fail = False
        expired = svc.request_upload(db, admin, AttachmentRequest(**payload(job)))
        row = db.get(Attachment, expired.attachment.id)
        row.created_at = datetime.now(timezone.utc) - timedelta(hours=1)
        db.flush()
        assert (
            client.put(
                "/api/v1" + expired.upload_url,
                content=PDF,
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 410
        )


def test_archive_is_audited_reversible_and_never_purges_storage(db, admin, documents):
    job, _, _, _, storage = documents
    with TestClient(app) as client:
        ticket = client.post("/api/v1/attachments/request", json=payload(job)).json()
        uid = ticket["attachment"]["id"]
        assert (
            client.put(
                "/api/v1" + ticket["upload_url"],
                content=PDF,
                headers={"Content-Type": "application/pdf"},
            ).status_code
            == 200
        )
        assert (
            client.request("DELETE", f"/api/v1/attachments/{uid}", json={"reason": ""}).status_code
            == 422
        )
        app.dependency_overrides[current_user] = lambda: Principal(
            admin.profile, admin.role, frozenset({"attachments.delete", "jobs.view"})
        )
        assert (
            client.request(
                "DELETE", f"/api/v1/attachments/{uid}", json={"reason": "Superseded drawing"}
            ).status_code
            == 403
        )
        app.dependency_overrides[current_user] = lambda: admin
        assert (
            client.request(
                "DELETE", f"/api/v1/attachments/{uid}", json={"reason": "Superseded drawing"}
            ).status_code
            == 200
        )
        assert client.get(f"/api/v1/attachments/{uid}/download").status_code == 404
        assert (
            client.get(
                "/api/v1/attachments", params={"entity_type": "jobs", "entity_id": str(job.id)}
            ).json()['items']
            == []
        )
        archived = client.get(
            "/api/v1/attachments",
            params={"entity_type": "jobs", "entity_id": str(job.id), "include_archived": "true"},
        ).json()['items']
        assert archived[0]["archive_reason"] == "Superseded drawing"
        assert (
            client.post(
                f"/api/v1/attachments/{uid}/restore", json={"reason": "Restore original record"}
            ).status_code
            == 200
        )
        assert client.get(f"/api/v1/attachments/{uid}/download").status_code == 200
        assert storage.removes == 0 and len(storage.objects) == 1
        actions = set(db.scalars(select(AuditLog.action).where(AuditLog.record_id == uid)))
        assert {"ATTACHMENT_UPLOADED", "ATTACHMENT_ARCHIVED", "ATTACHMENT_RESTORED"} <= actions


def test_private_bucket_fails_closed(monkeypatch):
    storage = SimpleNamespace(get_bucket=lambda name: SimpleNamespace(public=True))
    monkeypatch.setattr(svc, "auth_admin", lambda: SimpleNamespace(storage=storage))
    with pytest.raises(AppError) as error:
        svc.private_bucket()
    assert error.value.code == "STORAGE_NOT_PRIVATE"


def test_office_content_validation_and_unsupported_preview(db, admin, documents):
    job, _, _, _, _ = documents
    output = io.BytesIO()
    with ZipFile(output, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", "<document/>")
    content = output.getvalue()
    svc.validate_content(content, svc.TYPES[".docx"])
    with pytest.raises(AppError):
        svc.validate_content(content, svc.TYPES[".xlsx"])
    row = Attachment(
        entity_type="jobs",
        entity_id=job.id,
        job_id=job.id,
        file_name="drawing.docx",
        storage_path="test/docx",
        content_type=svc.TYPES[".docx"],
        size_bytes=len(content),
        uploaded_by=admin.profile.id,
        upload_status="ready",
    )
    db.add(row)
    db.flush()
    with pytest.raises(AppError) as error:
        svc.download(db, admin, row.id, preview=True)
    assert error.value.code == "PREVIEW_UNSUPPORTED"


@pytest.mark.skipif(
    os.getenv("RUN_SUPABASE_STORAGE_TEST") != "1", reason="Explicit live Storage smoke test"
)
def test_real_private_supabase_round_trip(db, admin):
    # Only the disposable local PostgreSQL DB gets business rows. The temporary
    # Storage object is this test's own unreferenced synthetic PDF and is cleaned up.
    assert any(port in str(db.bind.engine.url) for port in ('127.0.0.1:15432/','127.0.0.1:15422/'))
    customer = Customer(name="Storage verification " + uuid4().hex)
    db.add(customer)
    db.flush()
    job = Job(
        job_number="STORAGE-VERIFY-" + uuid4().hex,
        customer_id=customer.id,
        status="active",
        po_value=0,
    )
    db.add(job)
    db.flush()
    ticket = svc.request_upload(db, admin, AttachmentRequest(**payload(job)))
    row = db.get(Attachment, ticket.attachment.id)
    bucket = svc.private_bucket()
    try:
        svc.store_content(db, admin, row.id, PDF, "application/pdf")
        link = svc.download(db, admin, row.id)
        with httpx.Client() as client:
            assert client.get(link.signed_url).content == PDF
            public = (
                settings.supabase_url.rstrip("/")
                + "/storage/v1/object/public/"
                + settings.storage_bucket
                + "/"
                + row.storage_path
            )
            assert client.get(public).status_code != 200
            unsigned = (
                settings.supabase_url.rstrip("/")
                + "/storage/v1/object/"
                + settings.storage_bucket
                + "/"
                + row.storage_path
            )
            assert client.get(unsigned).status_code != 200
        assert bucket.download(row.storage_path) == PDF
    finally:
        bucket.remove([row.storage_path])


def test_contexts_only_include_authorized_records_and_invalid_links_are_hidden(
    db, admin, documents
):
    job, other, tag, inspection, _ = documents
    rows = svc.contexts(db, admin, job.id)
    assert {row["entity_type"] for row in rows} == {"jobs", "job_tags", "quality_inspections"}
    limited = Principal(admin.profile, admin.role, frozenset({"attachments.view", "jobs.view"}))
    assert {row["entity_type"] for row in svc.contexts(db, limited, job.id)} == {"jobs", "job_tags"}
    malformed = Attachment(
        entity_type="jobs",
        entity_id=job.id,
        job_id=other.id,
        file_name="wrong.pdf",
        storage_path="test/bad-link",
        content_type="application/pdf",
        size_bytes=10,
        upload_status="ready",
    )
    db.add(malformed)
    db.flush()
    assert svc.list_attachments(db, admin, "jobs", job.id) == []
    with pytest.raises(AppError) as error:
        svc.download(db, admin, malformed.id)
    assert error.value.code == "INVALID_ATTACHMENT_LINK"


def test_referenced_tag_cannot_be_removed_even_when_document_is_archived(db, admin, documents):
    from app.services.admin import delete_tag

    job, _, tag, _, _ = documents
    row = Attachment(
        entity_type="job_tags",
        entity_id=tag.id,
        job_id=job.id,
        file_name="drawing.pdf",
        storage_path="test/tag-ref",
        content_type="application/pdf",
        size_bytes=10,
        upload_status="ready",
        archived_at=datetime.now(timezone.utc),
    )
    db.add(row)
    db.flush()
    with pytest.raises(AppError) as error:
        delete_tag(db, job.id, tag.id)
    assert error.value.code == "TAG_REFERENCED"


def test_direct_metadata_reads_also_require_parent_permissions(db, admin, documents):
    from sqlalchemy import text

    from app.models.entities import Permission, Role, RolePermission

    job, _, _, _, _ = documents
    row = Attachment(
        entity_type="jobs",
        entity_id=job.id,
        job_id=job.id,
        file_name="private.pdf",
        storage_path="test/rls",
        content_type="application/pdf",
        size_bytes=10,
        upload_status="ready",
    )
    role = Role(name="Document-only " + uuid4().hex, is_system=False)
    db.add_all([row, role])
    db.flush()
    profile = Profile(
        id=uuid4(),
        name="Restricted document reader",
        email=uuid4().hex + "@example.com",
        role_id=role.id,
    )
    db.add(profile)
    db.flush()
    attach_permission = db.scalar(
        select(Permission.id).where(Permission.module == "attachments", Permission.action == "view")
    )
    job_permission = db.scalar(
        select(Permission.id).where(Permission.module == "jobs", Permission.action == "view")
    )
    db.add(RolePermission(role_id=role.id, permission_id=attach_permission))
    db.flush()
    # A disposable, non-superuser database role makes PostgreSQL enforce RLS.
    role_name = "doc_rls_" + uuid4().hex[:12]
    db.execute(text(f"CREATE ROLE {role_name} NOLOGIN"))
    db.execute(text(f"GRANT {role_name} TO CURRENT_USER"))
    db.execute(text(f"GRANT USAGE ON SCHEMA public TO {role_name}"))
    # CR2A-1 deliberately removed implicit PUBLIC EXECUTE; RLS callers need only these helpers.
    db.execute(text(f"GRANT EXECUTE ON FUNCTION current_app_user(),has_permission(text,text) TO {role_name}"))
    db.execute(
        text(
            f"GRANT SELECT ON attachments,jobs,job_tags,invoices,purchase_orders,stock_transactions,quality_inspections TO {role_name}"
        )
    )
    db.execute(
        text("SELECT set_config('request.jwt.claim.sub', :uid, true)"), {"uid": str(profile.id)}
    )
    try:
        db.execute(text(f"SET LOCAL ROLE {role_name}"))
        assert db.execute(text("SELECT id FROM attachments WHERE id=:id"),{'id':row.id}).all() == []
        db.execute(text("RESET ROLE"))
        db.add(RolePermission(role_id=role.id, permission_id=job_permission))
        db.flush()
        db.execute(text(f"SET LOCAL ROLE {role_name}"))
        assert [value[0] for value in db.execute(text("SELECT id FROM attachments WHERE id=:id"),{'id':row.id})] == [row.id]
    finally:
        db.execute(text("RESET ROLE"))
        db.execute(
            text("SELECT set_config('app.current_user_id', :uid, true)"),
            {"uid": str(admin.profile.id)},
        )
