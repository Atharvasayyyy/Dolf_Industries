"""Require linked-record permissions for direct attachment metadata reads too."""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("DROP POLICY read_permission ON attachments")
    op.execute("""CREATE POLICY read_permission ON attachments FOR SELECT USING (
      has_permission('attachments','view') AND upload_status='ready'
      AND (archived_at IS NULL OR has_permission('attachments','delete'))
      AND (job_id IS NULL OR has_permission('jobs','view'))
      AND CASE entity_type
        WHEN 'jobs' THEN has_permission('jobs','view') AND entity_id=job_id
          AND EXISTS(SELECT 1 FROM jobs j WHERE j.id=entity_id)
        WHEN 'job_tags' THEN has_permission('jobs','view')
          AND EXISTS(SELECT 1 FROM job_tags t WHERE t.id=entity_id AND t.job_id=attachments.job_id AND NOT t.is_deleted)
        WHEN 'invoices' THEN has_permission('invoices','view')
          AND EXISTS(SELECT 1 FROM invoices i WHERE i.id=entity_id AND i.job_id=attachments.job_id AND NOT i.is_deleted)
        WHEN 'purchase_orders' THEN has_permission('procurement','view')
          AND EXISTS(SELECT 1 FROM purchase_orders p WHERE p.id=entity_id AND p.job_id IS NOT DISTINCT FROM attachments.job_id)
        WHEN 'stock_transactions' THEN has_permission('stores','view')
          AND EXISTS(SELECT 1 FROM stock_transactions t WHERE t.id=entity_id AND t.job_id IS NOT DISTINCT FROM attachments.job_id)
        WHEN 'quality_inspections' THEN has_permission('quality','view')
          AND EXISTS(SELECT 1 FROM quality_inspections q JOIN job_tags t ON t.id=q.job_tag_id WHERE q.id=entity_id AND t.job_id=attachments.job_id AND NOT t.is_deleted)
        ELSE false END
    )""")


def downgrade():
    op.execute("DROP POLICY read_permission ON attachments")
    op.execute(
        "CREATE POLICY read_permission ON attachments FOR SELECT USING (has_permission('attachments','view'))"
    )
