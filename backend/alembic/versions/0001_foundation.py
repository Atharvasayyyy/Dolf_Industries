"""Phase 1 foundation from the versioned SQL source.

Revision ID: 0001
"""
from pathlib import Path

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Kept beside the migration in images so deployment does not depend on docs/.
    sql = Path(__file__).with_name("0001_foundation.sql").read_text(encoding="utf-8")
    op.get_bind().connection.driver_connection.execute(sql, prepare=False)


def downgrade() -> None:
    for table in ("invoices", "job_tags", "jobs", "customers", "profiles", "role_permissions", "roles", "permissions", "audit_logs"):
        op.execute(f'DROP TABLE "{table}" CASCADE')
    for function in ("audit_write()", "reject_audit_mutation()", "set_updated_at()", "has_permission(text,text)", "current_app_user()"):
        op.execute(f"DROP FUNCTION {function} CASCADE")
