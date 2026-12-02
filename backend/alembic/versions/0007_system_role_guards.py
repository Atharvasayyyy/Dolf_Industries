"""RBAC-002: enforce system-role and last-admin invariants in PostgreSQL."""
from alembic import op

revision = '0007'
down_revision = '0006'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
    CREATE UNIQUE INDEX one_system_role ON roles ((is_system)) WHERE is_system;
    CREATE FUNCTION protect_system_role() RETURNS trigger LANGUAGE plpgsql
    SECURITY DEFINER SET search_path=pg_catalog,public AS $$
    BEGIN
      IF TG_OP='TRUNCATE' THEN RAISE EXCEPTION 'Super Admin is locked' USING ERRCODE='23514'; END IF;
      IF OLD.is_system THEN RAISE EXCEPTION 'Super Admin is locked' USING ERRCODE='23514'; END IF;
      RETURN COALESCE(NEW,OLD);
    END $$;
    CREATE TRIGGER protect_system_role BEFORE UPDATE OR DELETE ON roles FOR EACH ROW EXECUTE FUNCTION protect_system_role();
    CREATE TRIGGER protect_system_role_truncate BEFORE TRUNCATE ON roles FOR EACH STATEMENT EXECUTE FUNCTION protect_system_role();

    CREATE FUNCTION protect_system_grants() RETURNS trigger LANGUAGE plpgsql
    SECURITY DEFINER SET search_path=pg_catalog,public AS $$
    BEGIN
      IF TG_OP='TRUNCATE' THEN RAISE EXCEPTION 'Super Admin permissions are locked' USING ERRCODE='23514'; END IF;
      IF EXISTS(SELECT 1 FROM public.roles WHERE id=OLD.role_id AND is_system) THEN
        RAISE EXCEPTION 'Super Admin permissions are locked' USING ERRCODE='23514';
      END IF;
      RETURN COALESCE(NEW,OLD);
    END $$;
    CREATE TRIGGER protect_system_grants BEFORE UPDATE OR DELETE ON role_permissions FOR EACH ROW EXECUTE FUNCTION protect_system_grants();
    CREATE TRIGGER protect_system_grants_truncate BEFORE TRUNCATE ON role_permissions FOR EACH STATEMENT EXECUTE FUNCTION protect_system_grants();

    CREATE FUNCTION grant_new_permission_to_system() RETURNS trigger LANGUAGE plpgsql
    SECURITY DEFINER SET search_path=pg_catalog,public AS $$
    BEGIN
      INSERT INTO public.role_permissions(role_id,permission_id)
        SELECT id,NEW.id FROM public.roles WHERE is_system
        ON CONFLICT(role_id,permission_id) DO NOTHING;
      RETURN NEW;
    END $$;
    CREATE TRIGGER grant_new_permission_to_system AFTER INSERT ON permissions FOR EACH ROW EXECUTE FUNCTION grant_new_permission_to_system();

    CREATE FUNCTION protect_last_admin() RETURNS trigger LANGUAGE plpgsql
    SECURITY DEFINER SET search_path=pg_catalog,public AS $$
    BEGIN
      IF TG_OP='TRUNCATE' THEN RAISE EXCEPTION 'Staff records cannot be truncated' USING ERRCODE='23514'; END IF;
      PERFORM pg_advisory_xact_lock(7719041);
      IF OLD.is_active AND EXISTS(SELECT 1 FROM public.roles WHERE id=OLD.role_id AND is_system)
         AND (TG_OP='DELETE' OR NOT NEW.is_active OR NEW.role_id<>OLD.role_id) THEN
        IF NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.roles r ON r.id=p.role_id
          WHERE r.is_system AND p.is_active AND p.id<>OLD.id) THEN
          RAISE EXCEPTION 'The last active Super Admin cannot be removed, deactivated or demoted' USING ERRCODE='23514';
        END IF;
      END IF;
      RETURN COALESCE(NEW,OLD);
    END $$;
    CREATE TRIGGER protect_last_admin BEFORE UPDATE OR DELETE ON profiles FOR EACH ROW EXECUTE FUNCTION protect_last_admin();
    CREATE TRIGGER protect_staff_truncate BEFORE TRUNCATE ON profiles FOR EACH STATEMENT EXECUTE FUNCTION protect_last_admin();
    """)


def downgrade():
    for table, trigger in [('profiles','protect_staff_truncate'),('profiles','protect_last_admin'),('permissions','grant_new_permission_to_system'),('role_permissions','protect_system_grants_truncate'),('role_permissions','protect_system_grants'),('roles','protect_system_role_truncate'),('roles','protect_system_role')]:
        op.execute(f'DROP TRIGGER {trigger} ON {table}')
    for name in ['protect_last_admin','grant_new_permission_to_system','protect_system_grants','protect_system_role']:
        op.execute(f'DROP FUNCTION {name}()')
    op.execute('DROP INDEX one_system_role')
