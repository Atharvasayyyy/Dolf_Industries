"""RBAC-003: JWT identity is authoritative for untrusted SQL roles."""
from alembic import op

revision = '0008'
down_revision = '0007'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
    CREATE OR REPLACE FUNCTION current_app_user() RETURNS uuid LANGUAGE sql STABLE
    SET search_path=pg_catalog,public AS $$
      SELECT CASE WHEN current_setting('role',true) IN ('anon','authenticated') THEN
        COALESCE(NULLIF(current_setting('request.jwt.claim.sub',true),''),
          NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
      ELSE COALESCE(NULLIF(current_setting('app.current_user_id',true),''),
          NULLIF(current_setting('request.jwt.claim.sub',true),''),
          NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid END
    $$;
    CREATE OR REPLACE FUNCTION has_permission(mod text,act text) RETURNS boolean LANGUAGE sql STABLE
    SECURITY DEFINER SET search_path=pg_catalog,public AS $$
      SELECT EXISTS(SELECT 1 FROM public.profiles p JOIN public.role_permissions rp ON rp.role_id=p.role_id
        JOIN public.permissions x ON x.id=rp.permission_id
        WHERE p.id=public.current_app_user() AND p.is_active AND x.module=mod AND x.action=act)
    $$;
    CREATE POLICY own_profile_read ON profiles FOR SELECT USING (id=public.current_app_user());
    """)


def downgrade():
    op.execute('DROP POLICY own_profile_read ON profiles')
    # Keep the safe identity resolver; rolling back a feature must not restore an impersonation path.
