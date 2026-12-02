"""CR2A-6: reject blank GRNs and case-insensitive reference duplicates."""
from alembic import op

revision = '0015'
down_revision = '0014'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
    DO $$ DECLARE item record; invalid text; BEGIN
      FOR item IN SELECT * FROM (VALUES ('suppliers','name'),('purchase_orders','po_number'),
        ('stock_transactions','grn_number')) AS refs(tbl,col) LOOP
        EXECUTE format('SELECT string_agg(ref || '' ['' || ids || '']'', ''; '') FROM (
          SELECT lower(trim(%I)) AS ref,string_agg(id::text,'', '' ORDER BY id) AS ids
          FROM public.%I WHERE %I IS NOT NULL GROUP BY lower(trim(%I)) HAVING count(*)>1) duplicates',
          item.col,item.tbl,item.col,item.col) INTO invalid;
        IF invalid IS NOT NULL THEN RAISE EXCEPTION 'Duplicate %.% references; resolve explicitly: %',item.tbl,item.col,invalid; END IF;
      END LOOP;
      SELECT string_agg(id::text,', ' ORDER BY id) INTO invalid FROM stock_transactions
        WHERE txn_type='inward' AND (grn_number IS NULL OR length(trim(grn_number))=0);
      IF invalid IS NOT NULL THEN RAISE EXCEPTION 'Blank inward GRNs; resolve explicitly: %',invalid; END IF;
      SELECT string_agg(id::text,', ' ORDER BY id) INTO invalid FROM stock_transactions
        WHERE grn_number<>trim(grn_number);
      IF invalid IS NOT NULL THEN RAISE EXCEPTION 'Untrimmed GRNs; trim explicitly before upgrade: %',invalid; END IF;
    END $$;
    CREATE UNIQUE INDEX grn_number_ci ON stock_transactions(lower(grn_number));
    CREATE UNIQUE INDEX po_number_ci ON purchase_orders(lower(trim(po_number)));
    CREATE UNIQUE INDEX suppliers_name_ci ON suppliers(lower(trim(name)));
    ALTER TABLE stock_transactions ADD CONSTRAINT inward_grn_required
      CHECK (txn_type<>'inward' OR (grn_number IS NOT NULL AND length(grn_number)>0 AND grn_number=trim(grn_number)));
    """)


def downgrade():
    op.execute("""
    ALTER TABLE stock_transactions DROP CONSTRAINT inward_grn_required;
    DROP INDEX grn_number_ci;
    DROP INDEX po_number_ci;
    DROP INDEX suppliers_name_ci;
    """)
