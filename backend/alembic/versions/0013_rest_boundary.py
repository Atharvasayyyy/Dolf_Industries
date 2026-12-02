"""CR2A-1: close the direct REST privilege boundary, with ACL rollback evidence."""
from alembic import op

revision = '0013'
down_revision = '0012'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
    CREATE SCHEMA cr2a_security;
    REVOKE ALL ON SCHEMA cr2a_security FROM PUBLIC;
    CREATE TABLE cr2a_security.rollback_commands (command text NOT NULL);
    DO $migration$
    DECLARE obj record; grant_row record; creator record; role_name text;
    BEGIN
      FOR obj IN SELECT c.*,n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S') LOOP
        FOR grant_row IN SELECT * FROM aclexplode(COALESCE(obj.relacl,
          acldefault(CASE WHEN obj.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,obj.relowner)))
          WHERE grantee=0 OR grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated')) LOOP
          INSERT INTO cr2a_security.rollback_commands VALUES(format('GRANT %s ON %s %I.%I TO %s%s',
            grant_row.privilege_type,CASE WHEN obj.relkind='S' THEN 'SEQUENCE' ELSE 'TABLE' END,
            obj.nspname,obj.relname,CASE WHEN grant_row.grantee=0 THEN 'PUBLIC'
            ELSE quote_ident(pg_get_userbyid(grant_row.grantee)) END,
            CASE WHEN grant_row.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END));
        END LOOP;
        IF obj.relkind IN ('r','p') AND EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
          EXECUTE format('CREATE POLICY cr2a_backend_only ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (false) WITH CHECK (false)',obj.relname);
          INSERT INTO cr2a_security.rollback_commands VALUES(format('DROP POLICY cr2a_backend_only ON public.%I',obj.relname));
        END IF;
        IF obj.relkind='v' THEN
          INSERT INTO cr2a_security.rollback_commands VALUES(format('ALTER VIEW public.%I %s',obj.relname,
            CASE WHEN 'security_invoker=true'=ANY(COALESCE(obj.reloptions,ARRAY[]::text[]))
              THEN 'SET (security_invoker=true)'
              WHEN 'security_invoker=false'=ANY(COALESCE(obj.reloptions,ARRAY[]::text[]))
              THEN 'SET (security_invoker=false)' ELSE 'RESET (security_invoker)' END));
          EXECUTE format('ALTER VIEW public.%I SET (security_invoker=true)',obj.relname);
        ELSIF obj.relkind='m' THEN
          RAISE EXCEPTION 'Materialized view % requires explicit REST exclusion before upgrade',obj.relname;
        END IF;
      END LOOP;
      FOR obj IN SELECT p.* FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' LOOP
        FOR grant_row IN SELECT * FROM aclexplode(COALESCE(obj.proacl,acldefault('f',obj.proowner)))
          WHERE grantee=0 OR grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated')) LOOP
          INSERT INTO cr2a_security.rollback_commands VALUES(format('GRANT EXECUTE ON FUNCTION %s TO %s%s',
            obj.oid::regprocedure,CASE WHEN grant_row.grantee=0 THEN 'PUBLIC'
            ELSE quote_ident(pg_get_userbyid(grant_row.grantee)) END,
            CASE WHEN grant_row.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END));
        END LOOP;
      END LOOP;
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
      REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
      REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
      FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I',role_name);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I',role_name);
        EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I',role_name);
      END LOOP;
      IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
        GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
        GRANT EXECUTE ON FUNCTION public.current_app_user(), public.has_permission(text,text) TO authenticated;
      END IF;
      -- Defaults are per creator: cover the migration owner and accessible creator roles.
      -- Supabase-managed owners cannot be altered by its restricted postgres role.
      FOR creator IN SELECT DISTINCT r.oid,r.rolname FROM pg_roles r WHERE r.oid IN (
        SELECT oid FROM pg_roles WHERE rolname=current_user
        UNION SELECT defaclrole FROM pg_default_acl WHERE defaclnamespace=0
          OR defaclnamespace='public'::regnamespace) AND pg_has_role(r.oid,'USAGE') LOOP
        FOR obj IN SELECT * FROM (VALUES ('r','TABLES'),('S','SEQUENCES'),('f','FUNCTIONS')) AS kinds(kind,label) LOOP
          -- Preserve the original relevant defaults (including implicit PUBLIC function EXECUTE).
          FOR grant_row IN SELECT * FROM aclexplode(COALESCE((SELECT defaclacl FROM pg_default_acl
            WHERE defaclrole=creator.oid AND defaclnamespace=0 AND defaclobjtype=obj.kind::"char"),
            acldefault(CASE WHEN obj.kind='S' THEN 's'::"char" ELSE obj.kind::"char" END,creator.oid)))
            WHERE grantee=0 OR grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated')) LOOP
            INSERT INTO cr2a_security.rollback_commands VALUES(format('ALTER DEFAULT PRIVILEGES FOR ROLE %I GRANT %s ON %s TO %s',
              creator.rolname,grant_row.privilege_type,obj.label,
              CASE WHEN grant_row.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(grant_row.grantee)) END));
          END LOOP;
          FOR grant_row IN SELECT a.* FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
            WHERE d.defaclrole=creator.oid AND d.defaclnamespace='public'::regnamespace
            AND d.defaclobjtype=obj.kind::"char" AND (a.grantee=0 OR a.grantee IN (
              SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated'))) LOOP
            INSERT INTO cr2a_security.rollback_commands VALUES(format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT %s ON %s TO %s',
              creator.rolname,grant_row.privilege_type,obj.label,
              CASE WHEN grant_row.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(grant_row.grantee)) END));
          END LOOP;
          -- Revoke both global and schema defaults; schema revocation alone cannot undo global grants.
          EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I REVOKE ALL ON %s FROM PUBLIC',creator.rolname,obj.label);
          EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON %s FROM PUBLIC',creator.rolname,obj.label);
          FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
            EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I REVOKE ALL ON %s FROM %I',creator.rolname,obj.label,role_name);
            EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON %s FROM %I',creator.rolname,obj.label,role_name);
          END LOOP;
        END LOOP;
      END LOOP;
      -- RLS also hides the revision table from authenticated REST clients.
      ALTER TABLE public.alembic_version ENABLE ROW LEVEL SECURITY;
    END $migration$;
    NOTIFY pgrst, 'reload schema';
    """)


def downgrade():
    op.execute("""
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
    DO $$ DECLARE r text; BEGIN
      FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I',r);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I',r);
        EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I',r);
      END LOOP;
    END $$;
    DO $$ DECLARE item record; BEGIN
      FOR item IN SELECT command FROM cr2a_security.rollback_commands LOOP
        EXECUTE item.command;
      END LOOP;
    END $$;
    ALTER TABLE public.alembic_version DISABLE ROW LEVEL SECURITY;
    DROP TABLE cr2a_security.rollback_commands;
    DROP SCHEMA cr2a_security;
    NOTIFY pgrst, 'reload schema';
    """)

