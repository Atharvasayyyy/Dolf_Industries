"""Add procurement activation and default material rate fields."""
from alembic import op

revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute("ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true")
    op.execute("ALTER TABLE materials ADD COLUMN IF NOT EXISTS default_rate numeric(14,2) NOT NULL DEFAULT 0 CHECK(default_rate >= 0)")

def downgrade() -> None:
    op.execute("ALTER TABLE materials DROP COLUMN IF EXISTS default_rate")
    op.execute("ALTER TABLE suppliers DROP COLUMN IF EXISTS is_active")
