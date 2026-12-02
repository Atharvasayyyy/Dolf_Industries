"""Track verified uploads and retain archived business documents."""

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE attachments ADD COLUMN upload_status text NOT NULL DEFAULT 'ready' CHECK(upload_status IN ('pending','ready'))"
    )
    op.execute("ALTER TABLE attachments ALTER COLUMN upload_status SET DEFAULT 'pending'")
    op.execute(
        "ALTER TABLE attachments ADD COLUMN uploaded_at timestamptz, ADD COLUMN content_sha256 text, ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES profiles(id), ADD COLUMN archive_reason text"
    )


def downgrade() -> None:
    # This only removes lifecycle metadata. Storage objects are never purged.
    op.execute(
        "ALTER TABLE attachments DROP COLUMN archive_reason, DROP COLUMN archived_by, DROP COLUMN archived_at, DROP COLUMN content_sha256, DROP COLUMN uploaded_at, DROP COLUMN upload_status"
    )
