"""Phase 2 procurement, stores, production and quality modules."""
from pathlib import Path

from alembic import op

revision = '0003'
down_revision = '0001'
branch_labels = None
depends_on = None
def upgrade() -> None:
    op.get_bind().connection.driver_connection.execute(Path(__file__).with_name('0003_phase2_modules.sql').read_text(encoding='utf-8'), prepare=False)
def downgrade() -> None:
    op.execute('DROP VIEW IF EXISTS v_stock_balance')
    for table in ('attachments','final_clearances','quality_inspections','production_updates','production_tag_stages','production_plans','production_stage_templates','stock_transactions','purchase_order_items','purchase_orders','materials','suppliers'):
        op.execute(f'DROP TABLE IF EXISTS "{table}" CASCADE')
