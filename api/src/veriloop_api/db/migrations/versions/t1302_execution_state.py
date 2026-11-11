"""Record in-flight execution attempts without assigning a test verdict."""

import sqlalchemy as sa
from alembic import op

revision = "t1302_execution_state"
down_revision = "t1301_execution_records"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "execution_record",
        sa.Column("state", sa.String(16), nullable=False, server_default="observed"),
    )
    op.add_column("execution_record", sa.Column("completed_at", sa.String(64), nullable=True))
    op.add_column("execution_record", sa.Column("error_kind", sa.String(32), nullable=True))


def downgrade():
    op.drop_column("execution_record", "error_kind")
    op.drop_column("execution_record", "completed_at")
    op.drop_column("execution_record", "state")
