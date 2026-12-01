"""Store append-only audit records for working model definitions."""

import sqlalchemy as sa
from alembic import op

revision = "t1603_definition_changes"
down_revision = "t1402_change_requests"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "definition_change",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("model_id", sa.String(64), sa.ForeignKey("constraint_model.id"), nullable=False),
        sa.Column("target_id", sa.Text(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("changed_by", sa.Text(), nullable=False),
        sa.Column("changed_at", sa.String(64), nullable=False),
        sa.Column("operation", sa.String(16), nullable=False),
        sa.Column("before", sa.JSON(), nullable=True),
        sa.Column("after", sa.JSON(), nullable=False),
    )
    op.create_index(
        "ix_definition_change_model_time", "definition_change", ["model_id", "changed_at", "id"]
    )


def downgrade() -> None:
    op.drop_table("definition_change")
