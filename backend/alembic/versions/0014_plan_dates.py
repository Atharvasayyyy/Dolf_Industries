"""CR2A-5: plan duration and date invariants, without repairing data silently."""
from alembic import op

revision = '0014'
down_revision = '0013'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
    DO $$ DECLARE invalid text; BEGIN
      SELECT string_agg(id::text,', ' ORDER BY id) INTO invalid FROM production_plans WHERE
        manufacturing_days < 0 OR manufacturing_days <> trunc(manufacturing_days)
        OR planned_completion_date < planned_start_date OR expected_completion_date < planned_start_date;
      IF invalid IS NOT NULL THEN RAISE EXCEPTION 'Invalid production plans; correct duration/dates explicitly: %',invalid; END IF;
    END $$;
    ALTER TABLE production_plans ADD CONSTRAINT plan_duration_valid
      CHECK (manufacturing_days IS NULL OR (manufacturing_days>=0 AND manufacturing_days=trunc(manufacturing_days)));
    ALTER TABLE production_plans ADD CONSTRAINT plan_dates_valid CHECK (
      (planned_completion_date IS NULL OR planned_start_date IS NULL OR planned_completion_date>=planned_start_date)
      AND (expected_completion_date IS NULL OR planned_start_date IS NULL OR expected_completion_date>=planned_start_date));
    """)


def downgrade():
    op.execute('ALTER TABLE production_plans DROP CONSTRAINT plan_dates_valid, DROP CONSTRAINT plan_duration_valid')
