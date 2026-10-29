"""T11.1 初始持久化表。"""

import sqlalchemy as sa
from alembic import op

revision = "t1101_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "constraint_model",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("document", sa.JSON(), nullable=False),
    )
    op.create_table(
        "requirement",
        sa.Column("pk", sa.Integer(), primary_key=True),
        sa.Column("model_id", sa.String(64), sa.ForeignKey("constraint_model.id"), nullable=False),
        sa.Column("item_id", sa.String(128), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.UniqueConstraint("model_id", "item_id"),
    )
    op.create_index("ix_requirement_model_id", "requirement", ["model_id"])
    op.create_table(
        "constraint_item",
        sa.Column("pk", sa.Integer(), primary_key=True),
        sa.Column("model_id", sa.String(64), sa.ForeignKey("constraint_model.id"), nullable=False),
        sa.Column("item_id", sa.String(128), nullable=False),
        sa.Column("category", sa.String(32), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.UniqueConstraint("model_id", "item_id"),
    )
    op.create_index("ix_constraint_item_model_id", "constraint_item", ["model_id"])
    op.create_table(
        "review_record",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("item_pk", sa.Integer(), sa.ForeignKey("constraint_item.pk"), nullable=False),
        sa.Column("decision", sa.String(32), nullable=False),
        sa.Column("reviewer", sa.String(255), nullable=False),
        sa.Column("at", sa.String(64), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
    )
    op.create_index("ix_review_record_item_pk", "review_record", ["item_pk"])
    op.create_table(
        "baseline",
        sa.Column("id", sa.String(128), primary_key=True),
        sa.Column("model_id", sa.String(64), sa.ForeignKey("constraint_model.id"), nullable=False),
        sa.Column("parent", sa.String(128), nullable=True),
        sa.Column("created_at", sa.String(64), nullable=False),
        sa.Column("approved_by", sa.String(255), nullable=False),
        sa.Column("change_request", sa.String(128), nullable=True),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
    )
    op.create_table(
        "change_request",
        sa.Column("id", sa.String(128), primary_key=True),
        sa.Column("content", sa.JSON(), nullable=False),
    )
    op.create_table(
        "trace_link",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("source", sa.String(128), nullable=False),
        sa.Column("target", sa.String(128), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
    )


def downgrade():
    op.drop_table("trace_link")
    op.drop_table("change_request")
    op.drop_table("baseline")
    op.drop_index("ix_review_record_item_pk", table_name="review_record")
    op.drop_table("review_record")
    op.drop_index("ix_constraint_item_model_id", table_name="constraint_item")
    op.drop_table("constraint_item")
    op.drop_index("ix_requirement_model_id", table_name="requirement")
    op.drop_table("requirement")
    op.drop_table("constraint_model")
