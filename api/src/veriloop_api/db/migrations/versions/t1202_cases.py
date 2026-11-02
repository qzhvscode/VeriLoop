"""Persist derivations and model import times."""

import sqlalchemy as sa
from alembic import op

revision = "t1202_cases"
down_revision = "t1101_initial"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("constraint_model", sa.Column("imported_at", sa.String(64), nullable=True))
    op.add_column("trace_link", sa.Column("baseline_id", sa.String(128), nullable=True))
    op.create_table(
        "derivation",
        sa.Column("baseline_id", sa.String(128), sa.ForeignKey("baseline.id"), primary_key=True),
    )
    op.create_table(
        "test_case",
        sa.Column("pk", sa.Integer(), primary_key=True),
        sa.Column("baseline_id", sa.String(128), sa.ForeignKey("baseline.id"), nullable=False),
        sa.Column("case_id", sa.String(128), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.UniqueConstraint("baseline_id", "case_id"),
    )
    op.create_index("ix_test_case_baseline_id", "test_case", ["baseline_id"])
    with op.batch_alter_table("trace_link") as batch:
        batch.create_foreign_key("fk_trace_baseline", "baseline", ["baseline_id"], ["id"])
        batch.create_unique_constraint(
            "uq_trace_baseline_edge", ["baseline_id", "source", "target", "kind"]
        )


def downgrade():
    with op.batch_alter_table("trace_link") as batch:
        batch.drop_constraint("uq_trace_baseline_edge", type_="unique")
        batch.drop_constraint("fk_trace_baseline", type_="foreignkey")
    op.drop_index("ix_test_case_baseline_id", table_name="test_case")
    op.drop_table("test_case")
    op.drop_table("derivation")
    op.drop_column("trace_link", "baseline_id")
    op.drop_column("constraint_model", "imported_at")
