"""RBAC-005: canonical role names, composite grants and view dependencies."""
from alembic import op

revision = '0009'
down_revision = '0008'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
    CREATE UNIQUE INDEX roles_name_ci ON roles(lower(btrim(name)));
    ALTER TABLE roles ADD CONSTRAINT role_name_valid CHECK(length(btrim(name)) BETWEEN 1 AND 200);
    CREATE UNIQUE INDEX profiles_email_ci ON profiles(lower(email));
    ALTER TABLE role_permissions DROP CONSTRAINT role_permissions_pkey;
    ALTER TABLE role_permissions ADD CONSTRAINT role_permissions_id_key UNIQUE(id);
    ALTER TABLE role_permissions ADD PRIMARY KEY(role_id,permission_id);
    INSERT INTO role_permissions(role_id,permission_id)
      SELECT DISTINCT rp.role_id,v.id FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
      JOIN permissions v ON v.module=p.module AND v.action='view' WHERE p.action<>'view'
      ON CONFLICT(role_id,permission_id) DO NOTHING;
    CREATE FUNCTION enforce_view_dependency() RETURNS trigger LANGUAGE plpgsql
    SECURITY DEFINER SET search_path=pg_catalog,public AS $$
    BEGIN
      IF EXISTS(SELECT 1 FROM public.role_permissions rp JOIN public.permissions p ON p.id=rp.permission_id
        WHERE rp.role_id=COALESCE(NEW.role_id,OLD.role_id) AND p.action<>'view' AND NOT EXISTS(
          SELECT 1 FROM public.role_permissions vp JOIN public.permissions v ON v.id=vp.permission_id
          WHERE vp.role_id=rp.role_id AND v.module=p.module AND v.action='view')) THEN
        RAISE EXCEPTION 'Higher actions require view permission in the same module' USING ERRCODE='23514';
      END IF;
      RETURN NULL;
    END $$;
    CREATE CONSTRAINT TRIGGER role_view_dependency AFTER INSERT OR UPDATE OR DELETE ON role_permissions
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_view_dependency();
    """)


def downgrade():
    op.execute('DROP TRIGGER role_view_dependency ON role_permissions')
    op.execute('DROP FUNCTION enforce_view_dependency()')
    op.execute('ALTER TABLE role_permissions DROP CONSTRAINT role_permissions_pkey')
    op.execute('ALTER TABLE role_permissions DROP CONSTRAINT role_permissions_id_key')
    op.execute('ALTER TABLE role_permissions ADD PRIMARY KEY(id)')
    op.execute('DROP INDEX profiles_email_ci')
    op.execute('ALTER TABLE roles DROP CONSTRAINT role_name_valid')
    op.execute('DROP INDEX roles_name_ci')
