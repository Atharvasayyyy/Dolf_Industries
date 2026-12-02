"""RBAC-010: preserve the original actor through the Auth deletion transaction."""
from alembic import op

revision='0011'
down_revision='0010'
branch_labels=None
depends_on=None


def upgrade():
    op.execute("""DO $migration$ BEGIN
      IF to_regprocedure('public.remove_staff_profile()') IS NULL THEN RETURN; END IF;
      EXECUTE $fn$ CREATE OR REPLACE FUNCTION public.remove_staff_profile() RETURNS trigger LANGUAGE plpgsql
      SECURITY DEFINER SET search_path=pg_catalog,public AS $body$
      BEGIN
        PERFORM set_config('app.current_user_id',COALESCE(OLD.raw_app_meta_data->>'dolf_delete_actor',''),true);
        DELETE FROM public.profiles WHERE id=OLD.id;
        RETURN OLD;
      END $body$; $fn$;
    END $migration$;""")


def downgrade():
    # Retain actor attribution until 0010 removes the Auth/profile integration.
    pass
