"""RBAC-003: allow server identity only on explicitly trusted SQL connections."""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
    CREATE OR REPLACE FUNCTION public.current_app_user() RETURNS uuid LANGUAGE sql STABLE
    SET search_path=pg_catalog,public AS $$
      SELECT CASE WHEN
        current_setting('role',true) IN ('postgres','service_role','dolphine_app') OR
        (current_setting('role',true)='none' AND session_user IN ('postgres','service_role','dolphine_app'))
      THEN COALESCE(NULLIF(current_setting('app.current_user_id',true),''),
          NULLIF(current_setting('request.jwt.claim.sub',true),''),
          NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
      ELSE COALESCE(NULLIF(current_setting('request.jwt.claim.sub',true),''),
          NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid END
    $$;
    """)


def downgrade():
    # Preserve the tightened trust boundary when rolling back features.
    pass
