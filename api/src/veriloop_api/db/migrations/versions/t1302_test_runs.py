"""Persist test runs and execution records."""

import sqlalchemy as sa
from alembic import op

revision = "t1302_test_runs"
down_revision = "t1205_derivation_time"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "test_run",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("baseline_id", sa.String(128), sa.ForeignKey("baseline.id"), nullable=False),
        sa.Column("mode", sa.String(32), nullable=False),
        sa.Column("target", sa.String(512), nullable=False),
        sa.Column("started_at", sa.String(64), nullable=False),
        sa.Column("finished_at", sa.String(64), nullable=True),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("selected_case_ids", sa.JSON(), nullable=False),
    )
    op.create_index("ix_test_run_baseline_id", "test_run", ["baseline_id"])
    op.create_table(
        "execution",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("run_id", sa.String(64), sa.ForeignKey("test_run.id"), nullable=False),
        sa.Column(
            "case_pk",
            sa.Integer(),
            sa.ForeignKey("test_case.pk", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("started_at", sa.String(64), nullable=False),
        sa.Column("finished_at", sa.String(64), nullable=True),
        sa.Column("prep", sa.JSON(), nullable=True),
        sa.Column("actual", sa.JSON(), nullable=True),
        sa.Column("verdict", sa.String(32), nullable=True),
        sa.Column("verdict_detail", sa.JSON(), nullable=True),
        sa.Column("corrected_verdict", sa.String(32), nullable=True),
        sa.Column("correction_reason", sa.Text(), nullable=True),
        sa.Column("corrected_by", sa.String(255), nullable=True),
        sa.Column("corrected_at", sa.String(64), nullable=True),
        sa.UniqueConstraint("run_id", "case_pk", name="uq_execution_run_case"),
    )
    op.create_index("ix_execution_run_id", "execution", ["run_id"])
    op.create_index("ix_execution_case_pk", "execution", ["case_pk"])


def downgrade():
    op.drop_index("ix_execution_case_pk", table_name="execution")
    op.drop_index("ix_execution_run_id", table_name="execution")
    op.drop_table("execution")
    op.drop_index("ix_test_run_baseline_id", table_name="test_run")
    op.drop_table("test_run")
