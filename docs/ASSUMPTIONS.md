# Assumptions and source gaps

The ten supplied assumptions apply: one company; one dynamic role per user; tag-based production in later phases; dispatch separate from completion; ledger stock in later phases; configurable future stages; read-only future accounts; Sales is a role; duplicate delivery fields consolidated; English/INR/Asia/Kolkata.

1. The supplied workspace was completely empty. In particular, the asserted source `docs/001_foundation_and_admin.sql` was absent. The initial SQL is reconstructed from the supplied Phase 1 field lists and constraints. It is not a transcription of the missing source and must be reconciled if that source becomes available.
2. Customers, invoices and tags use `is_deleted` for reversible removal and preserving history. Customer removal is blocked while referenced by a non-deleted job. A tag-reference registry provides the integration hook for later phases.
3. Until production tags gain stages in Phase 2, an explicit admin-managed job status is authoritative. Dispatch never changes status automatically.
4. `ld` is text because no type or calculation was specified. Delivery and commercial terms are text. `dispatched_at` is a timestamp; order dates are dates.
5. Global invoice listing is provided alongside job-scoped invoice writes. Profile password changes use authenticated Supabase session APIs.
6. Local application containers use Supabase Cloud Auth and PostgreSQL configured by environment. An optional local PostgreSQL service supports migrations and tests, but does not emulate Supabase Auth.
7. Phase 2 attachment uploads use the backend as the signed-upload contract; the browser uploads directly to the private `job-files` bucket after the request endpoint validates metadata. Storage deletion/download integration remains provider-configured through the returned storage path.
8. **Superseded by CR2A-7:** outward validation uses the global material balance across all jobs under a material lock. The common-stock redesign remains CR2B scope.


## CR2A assumptions to confirm with client

- **CR2A-8 — to confirm with client:** invoices and attachments remain writable on completed jobs for post-dispatch Accounts documentation. Existing role permissions still apply. Completed jobs block job/tag edits, production, quality and stock issues; stock returns and receipts remain allowed. Cancelled jobs block every linked write, including invoices, attachments, PO edits and receipts. Reopening to active/hold is required before editing closed job fields.
- Returns currently use the existing common-stock adjustment workflow, which has no job linkage. CR2A does not invent a new job-specific return workflow; CR2B owns the stock redesign.
