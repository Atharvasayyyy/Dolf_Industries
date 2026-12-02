"""CR2A-10: persist completion times from existing transition evidence."""
from sqlalchemy import text

from alembic import op

revision = '0016'
down_revision = '0015'
branch_labels = None
depends_on = None


def upgrade():
    op.execute('ALTER TABLE jobs ADD COLUMN completed_at timestamptz')
    result = op.get_bind().execute(text("""
      WITH history AS (SELECT record_id,max(created_at) AS completed_at FROM audit_logs
        WHERE table_name='jobs' AND action IN ('STATUS_CHANGED','UPDATE')
        AND after_data->>'status'='completed' AND COALESCE(before_data->>'status','')<>'completed'
        GROUP BY record_id)
      UPDATE jobs j SET completed_at=h.completed_at FROM history h
      WHERE j.id=h.record_id AND j.status='completed' RETURNING j.id
    """))
    print(f'CR2A-10: completion timestamps backfilled: {len(result.all())}')
    unknown = op.get_bind().execute(text("SELECT id,job_number FROM jobs WHERE status='completed' AND completed_at IS NULL ORDER BY id")).all()
    print(f'CR2A-10: completion timestamps unknown (not guessed): {len(unknown)}; {unknown}')


def downgrade():
    op.execute('ALTER TABLE jobs DROP COLUMN completed_at')
