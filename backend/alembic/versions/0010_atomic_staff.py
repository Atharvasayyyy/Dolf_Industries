"""RBAC-006: provision Auth and staff profiles in the same database transaction."""
from alembic import op

revision = '0010'
down_revision = '0009'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
    DO $migration$ BEGIN
      IF to_regclass('auth.users') IS NULL THEN RETURN; END IF;
      EXECUTE $fn$
      CREATE FUNCTION public.provision_staff_profile() RETURNS trigger LANGUAGE plpgsql
      SECURITY DEFINER SET search_path=pg_catalog,public AS $body$
      DECLARE staff jsonb; actor uuid;
      BEGIN
        staff=NEW.raw_app_meta_data->'dolf_staff';
        IF staff IS NULL OR EXISTS(SELECT 1 FROM public.profiles WHERE id=NEW.id) THEN RETURN NEW; END IF;
        actor=COALESCE((staff->>'actor_id')::uuid,NEW.id);
        PERFORM set_config('app.current_user_id',actor::text,true);
        INSERT INTO public.profiles(id,name,email,role_id,is_active)
          VALUES(NEW.id,staff->>'name',lower(NEW.email),(staff->>'role_id')::uuid,true);
        INSERT INTO public.audit_logs(table_name,record_id,actor_id,action,after_data)
          VALUES('profiles',NEW.id,actor,'USER_CREATED',jsonb_build_object('id',NEW.id,'name',staff->>'name','email',lower(NEW.email),'role_id',staff->>'role_id','is_active',true));
        RETURN NEW;
      END $body$;
      $fn$;
      EXECUTE 'CREATE TRIGGER provision_staff_profile AFTER INSERT OR UPDATE OF raw_app_meta_data ON auth.users FOR EACH ROW EXECUTE FUNCTION public.provision_staff_profile()';
      EXECUTE $fn$
      CREATE FUNCTION public.remove_staff_profile() RETURNS trigger LANGUAGE plpgsql
      SECURITY DEFINER SET search_path=pg_catalog,public AS $body$
      BEGIN
        DELETE FROM public.profiles WHERE id=OLD.id;
        RETURN OLD;
      END $body$;
      $fn$;
      EXECUTE 'CREATE TRIGGER remove_staff_profile BEFORE DELETE ON auth.users FOR EACH ROW EXECUTE FUNCTION public.remove_staff_profile()';
    END $migration$;
    """)


def downgrade():
    op.execute("""DO $$ BEGIN
      IF to_regclass('auth.users') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS provision_staff_profile ON auth.users;
        DROP TRIGGER IF EXISTS remove_staff_profile ON auth.users;
      END IF;
    END $$;
    DROP FUNCTION IF EXISTS public.provision_staff_profile();
    DROP FUNCTION IF EXISTS public.remove_staff_profile();
    """)
