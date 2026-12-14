"""Store user-defined derivation methods per model."""

import sqlalchemy as sa
from alembic import op

revision = "t1701_custom_methods"
down_revision = "t1604_scripts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "custom_method",
        sa.Column("pk", sa.Integer(), primary_key=True),
        sa.Column("model_id", sa.String(64), sa.ForeignKey("constraint_model.id"), nullable=False),
        sa.Column("key", sa.String(32), nullable=False),
        sa.Column("definition", sa.JSON(), nullable=False),
        sa.Column("admission", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.Text(), nullable=False),
        sa.Column("created_at", sa.String(64), nullable=False),
        sa.UniqueConstraint("model_id", "key"),
    )
    op.create_index("ix_custom_method_model_id", "custom_method", ["model_id"])


def downgrade() -> None:
    op.drop_table("custom_method")
