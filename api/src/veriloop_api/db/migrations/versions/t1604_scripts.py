"""SPEC-009：脚本、编译记录；测试运行的执行器；执行记录所用的脚本版本。"""

import sqlalchemy as sa
from alembic import op

revision = "t1604_scripts"
down_revision = "t1603_definition_changes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "script_compilation",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("baseline_id", sa.String(128), sa.ForeignKey("baseline.id"), nullable=False),
        sa.Column("case_id", sa.String(128), nullable=False),
        sa.Column("script_id", sa.String(64), nullable=True),
        sa.Column("provider", sa.String(128), nullable=True),
        sa.Column("model", sa.String(128), nullable=True),
        sa.Column("prompt_version", sa.String(128), nullable=False),
        sa.Column("temperature", sa.String(16), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("started_at", sa.String(64), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("result", sa.String(32), nullable=False),
        sa.Column("detail", sa.Text(), nullable=False),
    )
    op.create_index(
        "ix_script_compilation_case",
        "script_compilation",
        ["baseline_id", "case_id", "started_at"],
    )
    op.create_table(
        "script",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("baseline_id", sa.String(128), sa.ForeignKey("baseline.id"), nullable=False),
        sa.Column("case_id", sa.String(128), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.Column("check_issues", sa.JSON(), nullable=False),
        sa.Column(
            "compilation_id",
            sa.String(64),
            sa.ForeignKey("script_compilation.id"),
            nullable=False,
        ),
        sa.Column("reviewer", sa.String(255), nullable=True),
        sa.Column("review_comment", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.String(64), nullable=True),
        sa.UniqueConstraint("baseline_id", "case_id", "version", name="uq_script_case_version"),
    )
    with op.batch_alter_table("test_run") as batch:
        batch.add_column(
            sa.Column("executor", sa.String(16), nullable=False, server_default="adapter")
        )
    with op.batch_alter_table("execution") as batch:
        batch.add_column(sa.Column("script_id", sa.String(64), nullable=True))
        batch.add_column(sa.Column("script_version", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("execution") as batch:
        batch.drop_column("script_version")
        batch.drop_column("script_id")
    with op.batch_alter_table("test_run") as batch:
        batch.drop_column("executor")
    op.drop_table("script")
    op.drop_table("script_compilation")
