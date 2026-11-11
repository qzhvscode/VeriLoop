"""Store raw execution evidence with a protected reference to its test case."""

import sqlalchemy as sa
from alembic import op

revision = "t1301_execution_records"
down_revision = "t1205_derivation_time"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "execution_record",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column(
            "case_pk",
            sa.Integer(),
            sa.ForeignKey("test_case.pk", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("recorded_at", sa.String(64), nullable=False),
        sa.Column("evidence", sa.JSON(), nullable=False),
    )
    op.create_index("ix_execution_record_case_pk", "execution_record", ["case_pk"])


def downgrade():
    op.drop_index("ix_execution_record_case_pk", table_name="execution_record")
    op.drop_table("execution_record")
