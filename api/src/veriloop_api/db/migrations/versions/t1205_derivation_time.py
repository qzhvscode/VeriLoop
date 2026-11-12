"""Record when a baseline was derived."""

import sqlalchemy as sa
from alembic import op

revision = "t1205_derivation_time"
down_revision = "t1202_cases"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("derivation", sa.Column("derived_at", sa.String(64), nullable=True))


def downgrade():
    with op.batch_alter_table("derivation") as batch:
        batch.drop_column("derived_at")
