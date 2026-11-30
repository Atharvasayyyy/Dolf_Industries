-- Reconstructed because the input SQL was absent; see ASSUMPTIONS.md.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE permissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), module text NOT NULL, action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(module, action), CHECK(action IN ('view','create','edit','delete','approve','export'))
);
CREATE TABLE roles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, description text,
 is_system boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE role_permissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), role_id uuid NOT NULL REFERENCES roles(id),
 permission_id uuid NOT NULL REFERENCES permissions(id),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(role_id, permission_id)
);
CREATE TABLE profiles (
 id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
 role_id uuid NOT NULL REFERENCES roles(id), is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE customers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, address text,
 contact_person text, phone text, email text, is_deleted boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_number text NOT NULL CHECK(length(trim(job_number)) > 0),
 customer_id uuid NOT NULL REFERENCES customers(id), po_number text, po_date date,
 po_value numeric(14,2) NOT NULL DEFAULT 0 CHECK(po_value >= 0), delivery_date date,
 delivery_terms text, payment_terms text, insurance_scope text, penalty_clause text, ld text, ld_terms text,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','hold','completed','cancelled')),
 dispatched_at timestamptz, notes text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX jobs_number_ci ON jobs(lower(job_number));
CREATE INDEX jobs_customer_idx ON jobs(customer_id);
CREATE INDEX jobs_delivery_idx ON jobs(delivery_date, status);
CREATE TABLE job_tags (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES jobs(id),
 tag_number text NOT NULL CHECK(length(trim(tag_number)) > 0), item_description text,
 quantity numeric(12,3) NOT NULL CHECK(quantity > 0), item_rate numeric(14,2) NOT NULL CHECK(item_rate >= 0),
 is_deleted boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tags_number_ci ON job_tags(job_id, lower(tag_number)) WHERE NOT is_deleted;
CREATE INDEX tags_job_idx ON job_tags(job_id);
CREATE TABLE invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES jobs(id),
 invoice_number text NOT NULL CHECK(length(trim(invoice_number)) > 0), invoice_date date NOT NULL,
 amount numeric(14,2) NOT NULL CHECK(amount >= 0), notes text,
 is_deleted boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX invoices_number_ci ON invoices(lower(invoice_number));
CREATE INDEX invoices_job_idx ON invoices(job_id);
CREATE TABLE audit_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), table_name text NOT NULL, record_id uuid NOT NULL,
 job_id uuid, actor_id uuid, action text NOT NULL, before_data jsonb, after_data jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_job_idx ON audit_logs(job_id, created_at DESC);
CREATE INDEX audit_record_idx ON audit_logs(table_name, record_id, created_at DESC);
CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE FUNCTION current_app_user() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT COALESCE(NULLIF(current_setting('app.current_user_id', true), ''),
 NULLIF(current_setting('request.jwt.claim.sub', true), ''),
 (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
$$;
CREATE FUNCTION has_permission(mod text, act text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM profiles p JOIN role_permissions rp ON rp.role_id=p.role_id
 JOIN permissions x ON x.id=rp.permission_id WHERE p.id=current_app_user() AND p.is_active AND x.module=mod AND x.action=act)
$$;
CREATE FUNCTION audit_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old_row jsonb; new_row jsonb; row_data jsonb; linked_job uuid;
BEGIN
 IF TG_OP <> 'INSERT' THEN old_row = to_jsonb(OLD); END IF;
 IF TG_OP <> 'DELETE' THEN new_row = to_jsonb(NEW); END IF;
 row_data = COALESCE(new_row, old_row);
 IF TG_TABLE_NAME = 'jobs' THEN linked_job = (row_data->>'id')::uuid;
 ELSIF TG_TABLE_NAME IN ('job_tags','invoices') THEN linked_job = (row_data->>'job_id')::uuid; END IF;
 INSERT INTO audit_logs(table_name,record_id,job_id,actor_id,action,before_data,after_data)
 VALUES(TG_TABLE_NAME,(row_data->>'id')::uuid,linked_job,current_app_user(),TG_OP,old_row,new_row);
 RETURN COALESCE(NEW, OLD);
END $$;
CREATE FUNCTION reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Audit logs are append-only'; END $$;
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();
CREATE TRIGGER immutable_audit_truncate BEFORE TRUNCATE ON audit_logs FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_mutation();
DO $$ DECLARE t text; m text; BEGIN
 FOREACH t IN ARRAY ARRAY['permissions','roles','role_permissions','profiles','customers','jobs','job_tags','invoices'] LOOP
 EXECUTE format('CREATE TRIGGER updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',t);
 EXECUTE format('CREATE TRIGGER audited AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_write()',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['permissions','roles','role_permissions','profiles','customers','jobs','job_tags','invoices','audit_logs'] LOOP
 m = CASE t WHEN 'role_permissions' THEN 'roles' WHEN 'profiles' THEN 'users' WHEN 'job_tags' THEN 'jobs' WHEN 'audit_logs' THEN 'audit' ELSE t END;
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY read_permission ON %I FOR SELECT USING (has_permission(%L, ''view''))',t,m);
 END LOOP;
END $$;
INSERT INTO permissions(module,action)
 SELECT m,a FROM unnest(ARRAY['jobs','customers','invoices','users','roles','permissions','audit','procurement','stores','production','quality','accounts','dashboard','attachments']) m
 CROSS JOIN unnest(ARRAY['view','create','edit','delete','approve','export']) a;
INSERT INTO roles(name,description,is_system) VALUES('Super Admin','System administrator with all permissions',true);
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.is_system;
-- Explicitly block Supabase direct writes, even if project-wide defaults grant them.
DO $$ DECLARE r text; BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN
 EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM %I',r);
 EXECUTE format('GRANT SELECT ON permissions,roles,role_permissions,profiles,customers,jobs,job_tags,invoices,audit_logs TO %I',r);
 END IF;
 END LOOP;
END $$;
