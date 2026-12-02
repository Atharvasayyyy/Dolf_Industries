# Private document management

## Where to use it

- Jobs → open a job → Documents. Choose the job, tag, invoice, purchase order,
  stores transaction or inspection to associate the file with that exact record.
- Production → select a job and tag → Documents for drawings and tag documents.
- Procurement → open a purchase order → Documents.
- Stores → Ledger → Documents on a transaction, including general-stock receipts.
- Quality → select a tag → select an inspection document record.

No new document categories are stored. `entity_type` uses existing table names:
`jobs`, `job_tags`, `invoices`, `purchase_orders`, `stock_transactions`, and
`quality_inspections`. Job associations are derived from actual parent records;
supplied mismatched job IDs are rejected.

## Upload contract

1. `POST /attachments/request` validates the parent record, permissions, name,
   extension, content type and declared size. It returns a pending reservation
   and an authenticated API upload endpoint, not a fake signed storage path.
2. `PUT /attachments/{id}/content` accepts raw file bytes, with the user's bearer
   token and expected Content-Type. The API enforces a 20 MB limit while reading,
   checks actual size and file signatures/container structure, and uploads to
   Supabase Storage with overwrite disabled. No multipart dependency is needed.
3. Only verified uploads become available in lists/downloads. The upload timestamp,
   uploader and SHA-256 digest are saved and `ATTACHMENT_UPLOADED` is audited.

The browser reports byte progress separately from server validation/saving. Failed
uploads can retry the same reservation for 30 minutes. Identical completed retries
are idempotent; different bytes cannot overwrite a completed attachment. A lost
Storage response can recover only when the existing object has the same digest.
Unfinished reservations contain metadata only and are hidden from document lists.

Supported types retain the existing allowlist: PDF, PNG, JPEG, WebP, DOC, DOCX, XLS,
XLSX. File signature checks are not malware scanning. Office documents download
for opening in their own application; PDF and raster images support private previews.

## Authorization and storage

The configured `STORAGE_BUCKET` defaults to private `job-files`. The backend refuses
public or unavailable buckets. The bucket has a 20 MB limit and allowed MIME types;
no public/authenticated direct object-access policies are created. All Storage
operations use server-side credentials. The React application uses its existing
Supabase authentication client and never receives the service-role key.

Every attachment action requires its attachment permission plus view permission on
the linked record's module. Job-linked documents additionally require `jobs.view`.
Quality documents resolve their job through the real inspection/tag relationship.
Completing a pending upload requires its original uploader. Permissions follow
the application's existing module access model; no new per-job assignment scheme
or automatic role grants are introduced.

Direct attachment metadata reads are also protected by RLS using the linked
record's actual module and job association. Unsupported types, mismatched links,
pending files and unauthorized archived metadata are not exposed.

`GET /attachments/{id}/download` rechecks authorization and returns a signed URL
valid for 120 seconds. `preview=true` is limited to PDF/raster images. URL responses
are not cacheable. Image previews suppress referrers. PDFs open in a separate
browser tab with no opener or referrer access, rather than embedding an active
document inside the application.
Signed links remain bearer capabilities until expiration, even after a document is
archived or a user's permission changes. This follows Supabase's
[private bucket and signed URL model](https://supabase.com/docs/guides/storage/buckets/fundamentals).

## Archive and audit

`DELETE /attachments/{id}` archives with a required reason; it does not remove the
metadata row or Storage object. It requires `attachments.delete` and edit permission
on the parent module. `POST /attachments/{id}/restore` reverses this action with a
reason and the same permissions. Both actions write job-linked audit history.
Archived files cannot receive new signed download URLs until restored. There is no
permanent purge endpoint. Tags referenced by verified documents remain protected
from removal, including when their files are archived.

## Setup and verification

Run `alembic upgrade head` for migrations 0005–0006. Run
`python -m scripts.configure_storage` from the backend directory to create a missing
private bucket with restrictions. Existing public buckets are rejected rather than
silently used. The live bucket and migrations were configured for this workspace.

The tests cover real PostgreSQL records, uploader/module permissions, cross-job
spoofing, direct RLS reads, content/size limits, provider failures, expiration,
idempotent retry, previews, protected references and reversible audited archival.
Frontend tests cover selection, progress, retry, authorization, private preview,
download initiation and archive/restore feedback.

The optional `RUN_SUPABASE_STORAGE_TEST=1` test exercises real private Storage with
disposable local PostgreSQL records and a synthetic PDF. It verifies signed download
bytes, denies public/unsigned access, and removes only its own test object. It refuses
to run against a database URL other than the isolated localhost test instance.
